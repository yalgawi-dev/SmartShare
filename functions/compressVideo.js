const { onRequest } = require("firebase-functions/v2/https");
const cors = require("cors")({ origin: true });
const { execFile } = require("child_process");
const { promisify } = require("util");
const crypto = require("crypto");
const fs = require("fs/promises");
const os = require("os");
const path = require("path");

const execFileAsync = promisify(execFile);

const DEFAULT_BUCKET =
  process.env.FIREBASE_STORAGE_BUCKET || "myspace-da215.firebasestorage.app";

let adminSdk = null;
function getBucket() {
  if (!adminSdk) {
    adminSdk = require("firebase-admin");
  }
  if (!adminSdk.apps.length) {
    adminSdk.initializeApp({ storageBucket: DEFAULT_BUCKET });
  }
  return adminSdk.storage().bucket(DEFAULT_BUCKET);
}

function isSafePath(p, allowedPrefixes) {
  if (typeof p !== "string" || !p || p.includes("..") || p.startsWith("/")) {
    return false;
  }
  return allowedPrefixes.some((prefix) => p.startsWith(prefix));
}

function buildDownloadUrl(bucketName, filePath, token) {
  return `https://firebasestorage.googleapis.com/v0/b/${bucketName}/o/${encodeURIComponent(
    filePath
  )}?alt=media&token=${token}`;
}

/**
 * compressVideo (Cloud Function v2):
 * Downloads a raw uploaded video from Firebase Storage (`videos/raw/...`),
 * transcodes it with FFmpeg (H.264 CRF 24, max 1280px, AAC 96k, +faststart)
 * for 70%-85% size reduction with imperceptible mobile quality loss,
 * generates a crisp thumbnail, deletes the heavy raw file, and returns permanent URLs.
 */
exports.compressVideo = onRequest(
  {
    memory: "2GiB",
    cpu: 2,
    timeoutSeconds: 300,
    cors: true,
    invoker: "public",
  },
  (req, res) => {
    return cors(req, res, async () => {
      if (req.method !== "POST") {
        return res.status(405).json({ error: "Method not allowed. Use POST." });
      }

      const {
        rawPath,
        targetPath,
        thumbPath,
        maxDimension = 1280,
        crf = 24,
      } = req.body || {};

      if (!isSafePath(rawPath, ["videos/raw/"])) {
        return res.status(400).json({ error: "Invalid rawPath" });
      }
      if (
        !isSafePath(targetPath, ["videos/", "spaces/", "fileshare/", "vault/"]) ||
        !targetPath.toLowerCase().endsWith(".mp4")
      ) {
        return res.status(400).json({ error: "Invalid targetPath" });
      }
      if (
        thumbPath &&
        (!isSafePath(thumbPath, ["videos/", "spaces/", "fileshare/", "vault/"]) ||
          !/\.(jpg|jpeg|webp)$/i.test(thumbPath))
      ) {
        return res.status(400).json({ error: "Invalid thumbPath" });
      }

      const jobId = crypto.randomUUID();
      const tmpDir = os.tmpdir();
      const rawExt = path.extname(rawPath) || ".mp4";
      const tmpIn = path.join(tmpDir, `in_${jobId}${rawExt}`);
      const tmpOut = path.join(tmpDir, `out_${jobId}.mp4`);
      const tmpThumb = path.join(tmpDir, `thumb_${jobId}.jpg`);

      try {
        const ffmpegPath = require("ffmpeg-static");
        if (!ffmpegPath) {
          throw new Error("ffmpeg-static binary not found");
        }

        const bucket = getBucket();
        const rawFile = bucket.file(rawPath);

        const [exists] = await rawFile.exists();
        if (!exists) {
          return res.status(404).json({ error: "Raw video not found in Storage" });
        }

        // 1. Download raw video to /tmp
        await rawFile.download({ destination: tmpIn });
        const inStat = await fs.stat(tmpIn);
        const originalBytes = inStat.size;

        // 2. Transcode with FFmpeg (H.264 +faststart, even dimensions, universal iOS/Android playback)
        const clampedMax = Math.min(Math.max(parseInt(maxDimension, 10) || 1280, 480), 1920);
        const clampedCrf = Math.min(Math.max(parseInt(crf, 10) || 24, 18), 30);

        const scaleFilter = `scale='min(${clampedMax},iw)':'min(${clampedMax},ih)':force_original_aspect_ratio=decrease,scale=trunc(iw/2)*2:trunc(ih/2)*2`;

        await execFileAsync(
          ffmpegPath,
          [
            "-y",
            "-i",
            tmpIn,
            "-vf",
            scaleFilter,
            "-c:v",
            "libx264",
            "-preset",
            "veryfast",
            "-crf",
            String(clampedCrf),
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-b:a",
            "96k",
            "-ac",
            "2",
            "-movflags",
            "+faststart",
            "-max_muxing_queue_size",
            "1024",
            tmpOut,
          ],
          { maxBuffer: 10 * 1024 * 1024 }
        );

        const outStat = await fs.stat(tmpOut);
        const compressedBytes = outStat.size;

        // 3. Generate lightweight thumbnail (try 0.5s, fallback to 0.0s for ultra-short clips)
        let thumbnailUrl = undefined;
        if (thumbPath) {
          let thumbGenerated = false;
          for (const seekSec of ["0.5", "0"]) {
            try {
              await execFileAsync(
                ffmpegPath,
                [
                  "-y",
                  "-ss",
                  seekSec,
                  "-i",
                  tmpOut,
                  "-vframes",
                  "1",
                  "-vf",
                  "scale='min(640,iw)':-2",
                  "-q:v",
                  "4",
                  tmpThumb,
                ],
                { maxBuffer: 4 * 1024 * 1024 }
              );
              const tStat = await fs.stat(tmpThumb);
              if (tStat.size > 0) {
                thumbGenerated = true;
                break;
              }
            } catch {
              // retry with 0s
            }
          }

          if (thumbGenerated) {
            const thumbToken = crypto.randomUUID();
            await bucket.upload(tmpThumb, {
              destination: thumbPath,
              metadata: {
                contentType: "image/jpeg",
                cacheControl: "public, max-age=31536000, immutable",
                metadata: { firebaseStorageDownloadTokens: thumbToken },
              },
            });
            thumbnailUrl = buildDownloadUrl(bucket.name, thumbPath, thumbToken);
          }
        }

        // 4. Upload compressed MP4 to targetPath
        const videoToken = crypto.randomUUID();
        await bucket.upload(tmpOut, {
          destination: targetPath,
          metadata: {
            contentType: "video/mp4",
            cacheControl: "public, max-age=31536000, immutable",
            metadata: { firebaseStorageDownloadTokens: videoToken },
          },
        });
        const compressedUrl = buildDownloadUrl(bucket.name, targetPath, videoToken);

        // 5. Delete raw heavy file immediately so Storage stays lean
        await rawFile.delete({ ignoreNotFound: true }).catch((delErr) => {
          console.warn("[compressVideo] Non-fatal raw cleanup warning:", delErr?.message);
        });

        const savingsPercent =
          originalBytes > 0
            ? Math.max(0, Math.round(((originalBytes - compressedBytes) / originalBytes) * 100))
            : 0;

        return res.status(200).json({
          compressedUrl,
          thumbnailUrl,
          originalBytes,
          compressedBytes,
          savingsPercent,
        });
      } catch (err) {
        console.error("[compressVideo] error:", err);
        return res.status(500).json({ error: err.message || "Video compression failed" });
      } finally {
        await Promise.allSettled([
          fs.unlink(tmpIn),
          fs.unlink(tmpOut),
          fs.unlink(tmpThumb),
        ]);
      }
    });
  }
);
