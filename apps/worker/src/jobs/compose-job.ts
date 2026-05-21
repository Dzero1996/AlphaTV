import { db } from "@alphatv/db";
import type { CompositionRecipe, VideoClip, AudioTrack } from "@alphatv/core";
import { spawn } from "child_process";
import path from "path";
import fs from "fs/promises";

const STORAGE_DIR =
  process.env.STORAGE_DIR ?? path.join(process.cwd(), "..", "..", "storage");

export interface ComposeJobData {
  executionId: string;
  nodeId: string;
  recipe: CompositionRecipe;
  downloadDir: string;
}

export async function composeJob(jobData: ComposeJobData | undefined) {
  if (!jobData) return { success: false, error: "No job data" };
  const { executionId, nodeId, recipe } = jobData;

  console.log(
    `Composing video for node ${nodeId}: ${recipe.clips.length} clips, ${recipe.transitions.length} transitions, ${recipe.audioTracks.length} audio tracks`,
  );

  try {
    await updateNodeStatus(executionId, nodeId, "running", 0);

    const outputDir = path.join(STORAGE_DIR, executionId, nodeId);
    await fs.mkdir(outputDir, { recursive: true });

    const outputFile = path.join(outputDir, `composed-${Date.now()}.mp4`);
    const srtFile = path.join(outputDir, "subtitles.srt");
    await fs.writeFile(srtFile, recipe.subtitleSrt, "utf-8");

    const hasTransitions = recipe.transitions.some(
      (t) => t.type !== "none",
    );

    if (hasTransitions) {
      await composeWithTransitions(
        recipe.clips,
        recipe.transitions,
        recipe.audioTracks,
        recipe.subtitleConfig.burnToVideo ? srtFile : null,
        recipe.subtitleConfig,
        recipe.fps,
        recipe.width,
        recipe.height,
        outputDir,
        outputFile,
      );
    } else {
      await composeSimple(
        recipe.clips,
        recipe.audioTracks,
        recipe.subtitleConfig.burnToVideo ? srtFile : null,
        recipe.subtitleConfig,
        recipe.width,
        recipe.height,
        outputDir,
        outputFile,
      );
    }

    await updateNodeStatus(executionId, nodeId, "completed", 100, undefined, [
      outputFile,
    ]);

    return { success: true, outputPath: outputFile };
  } catch (error) {
    console.error(`Compose job failed for node ${nodeId}:`, error);
    await updateNodeStatus(
      executionId,
      nodeId,
      "failed",
      0,
      undefined,
      [],
      error instanceof Error ? error.message : String(error),
    );
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

async function composeSimple(
  clips: VideoClip[],
  audioTracks: AudioTrack[],
  srtFile: string | null,
  subConfig: { fontSize: number; fontColor: string; position: "bottom" | "top" },
  width: number,
  height: number,
  workDir: string,
  outputFile: string,
): Promise<void> {
  const listFile = path.join(workDir, "concat-list.txt");
  const normalizedClips = await normalizeInputs(clips, workDir);
  const listContent = normalizedClips
    .map((p) => `file '${path.resolve(p)}'`)
    .join("\n");
  await fs.writeFile(listFile, listContent, "utf-8");

  const args: string[] = ["-f", "concat", "-safe", "0", "-i", listFile];

  const hasAudioTracks = audioTracks.length > 0;
  if (hasAudioTracks) {
    const normalizedAudio = await normalizeAudioInputs(audioTracks, workDir);
    for (const a of normalizedAudio) {
      args.push("-i", a.path);
    }
  }

  const videoFilters: string[] = [];
  if (srtFile) {
    const escapedSrt = path.resolve(srtFile).replace(/\\/g, "/").replace(/:/g, "\\:");
    const alignY =
      subConfig.position === "top"
        ? `h/${height}-text_h-20`
        : "h-text_h-20";
    videoFilters.push(
      `subtitles='${escapedSrt}':force_style='FontSize=${subConfig.fontSize},PrimaryColour=&H${bgrColor(subConfig.fontColor)},Alignment=2'`,
    );
  }

  let filterComplex = "";
  if (videoFilters.length > 0) {
    filterComplex += `[0:v]${videoFilters.join(",")}[vout]`;
  }

  if (hasAudioTracks) {
    const audioInputs = ["[0:a]"];
    for (let i = 0; i < audioTracks.length; i++) {
      const a = audioTracks[i]!;
      const idx = i + 1;
      audioInputs.push(
        `[${idx}:a]adelay=${a.startMs}|${a.startMs},volume=${a.volume}[a${idx}]`,
      );
    }
    const amixInputs = ["[0:a]"];
    for (let i = 0; i < audioTracks.length; i++) {
      amixInputs.push(`[a${i + 1}]`);
    }
    const totalInputs = audioTracks.length + 1;
    filterComplex += `${filterComplex ? ";" : ""}${audioInputs.join(";")};${amixInputs.join("")}amix=inputs=${totalInputs}:duration=first[aout]`;
  }

  if (filterComplex) {
    args.push("-filter_complex", filterComplex);
    args.push("-map", "[vout]");
    if (hasAudioTracks) args.push("-map", "[aout]");
    else args.push("-map", "0:a?");
  } else {
    args.push("-map", "0:v", "-map", "0:a?");
  }

  args.push("-c:v", "libx264", "-preset", "fast", "-crf", "23");
  if (hasAudioTracks) args.push("-c:a", "aac", "-b:a", "192k");
  else args.push("-c:a", "copy");
  args.push("-y", outputFile);

  await runFfmpeg(args);
}

async function composeWithTransitions(
  clips: VideoClip[],
  transitions: { type: string; durationMs: number }[],
  audioTracks: AudioTrack[],
  srtFile: string | null,
  subConfig: { fontSize: number; fontColor: string; position: "bottom" | "top" },
  fps: number,
  width: number,
  height: number,
  workDir: string,
  outputFile: string,
): Promise<void> {
  const normalizedClips = await normalizeInputs(clips, workDir);
  const args: string[] = [];

  for (const clip of normalizedClips) {
    args.push("-i", clip);
  }

  const hasAudioTracks = audioTracks.length > 0;
  if (hasAudioTracks) {
    const normalizedAudio = await normalizeAudioInputs(audioTracks, workDir);
    for (const a of normalizedAudio) {
      args.push("-i", a.path);
    }
  }

  const parts: string[] = [];
  const clipCount = normalizedClips.length;
  let offset = 0;

  for (let i = 1; i < clipCount; i++) {
    offset += clips[i - 1]!.durationMs / 1000;
    const xDur = transitions[i - 1]!.durationMs / 1000;
    const prevLabel = i === 1 ? `[0:v]` : `[v${i - 1}]`;
    const nextVid = `[${i}:v]`;
    const outLabel = i === clipCount - 1 ? `[vout]` : `[v${i}]`;

    parts.push(
      `${prevLabel}${nextVid}xfade=transition=fade:duration=${xDur.toFixed(3)}:offset=${offset.toFixed(3)}${outLabel}`,
    );

    offset -= xDur;
  }

  let filterComplex = parts.join(";");

  if (srtFile) {
    const escapedSrt = path.resolve(srtFile).replace(/\\/g, "/").replace(/:/g, "\\:");
    filterComplex += `;[vout]subtitles='${escapedSrt}':force_style='FontSize=${subConfig.fontSize},PrimaryColour=&H${bgrColor(subConfig.fontColor)},Alignment=2'[voutsub]`;
  }

  const audioInputs: string[] = [];
  if (hasAudioTracks) {
    const clipAudioInputs: string[] = [];
    for (let i = 0; i < clipCount; i++) {
      clipAudioInputs.push(`[${i}:a]`);
    }

    const lastClipAudioIdx = clipCount - 1;
    const totalAudioInputs = clipCount + audioTracks.length;
    const amixParts: string[] = [];

    for (let i = 0; i < clipCount; i++) {
      amixParts.push(`[${i}:a]`);
    }

    for (let i = 0; i < audioTracks.length; i++) {
      const a = audioTracks[i]!;
      const idx = clipCount + i;
      audioInputs.push(
        `[${idx}:a]adelay=${a.startMs}|${a.startMs},volume=${a.volume}[am${idx}]`,
      );
      amixParts.push(`[am${idx}]`);
    }

    filterComplex += `;${audioInputs.join(";")};${amixParts.join("")}amix=inputs=${totalAudioInputs}:duration=first[aout]`;
  }

  args.push("-filter_complex", filterComplex);

  const videoOut = srtFile ? "[voutsub]" : "[vout]";
  args.push("-map", videoOut);
  if (hasAudioTracks) args.push("-map", "[aout]");
  else args.push("-map", "0:a?");

  args.push("-c:v", "libx264", "-preset", "fast", "-crf", "23");
  if (hasAudioTracks) args.push("-c:a", "aac", "-b:a", "192k");
  else args.push("-c:a", "copy");
  args.push("-y", outputFile);

  await runFfmpeg(args);
}

async function normalizeInputs(
  clips: VideoClip[],
  workDir: string,
): Promise<string[]> {
  const normalized: string[] = [];
  for (const clip of clips) {
    if (clip.videoUrl.startsWith("http")) {
      const localPath = path.join(workDir, path.basename(clip.videoUrl));
      try {
        await fs.access(localPath);
        normalized.push(localPath);
      } catch {
        const resp = await fetch(clip.videoUrl);
        if (!resp.ok)
          throw new Error(`Failed to download ${clip.videoUrl}`);
        const buf = Buffer.from(await resp.arrayBuffer());
        await fs.writeFile(localPath, buf);
        normalized.push(localPath);
      }
    } else {
      normalized.push(clip.videoUrl);
    }
  }
  return normalized;
}

async function normalizeAudioInputs(
  tracks: AudioTrack[],
  workDir: string,
): Promise<{ path: string; track: AudioTrack }[]> {
  const result: { path: string; track: AudioTrack }[] = [];
  for (const track of tracks) {
    if (track.url.startsWith("http")) {
      const localPath = path.join(workDir, path.basename(track.url));
      try {
        await fs.access(localPath);
        result.push({ path: localPath, track });
      } catch {
        const resp = await fetch(track.url);
        if (!resp.ok)
          throw new Error(`Failed to download audio ${track.url}`);
        const buf = Buffer.from(await resp.arrayBuffer());
        await fs.writeFile(localPath, buf);
        result.push({ path: localPath, track });
      }
    } else {
      result.push({ path: track.url, track });
    }
  }
  return result;
}

function bgrColor(color: string): string {
  const hex = color.replace("#", "");
  if (hex.length !== 6) return "FFFFFF";
  return hex.substring(4, 6) + hex.substring(2, 4) + hex.substring(0, 2);
}

function runFfmpeg(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn("ffmpeg", args, {
      stdio: ["ignore", "pipe", "pipe"],
    });

    let stderr = "";
    if (proc.stderr) {
      proc.stderr.on("data", (data: Buffer) => {
        stderr += data.toString();
      });
    }

    proc.on("close", (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`ffmpeg exited ${code}: ${stderr.slice(-500)}`));
      }
    });

    proc.on("error", (err) => {
      reject(new Error(`ffmpeg spawn failed: ${err.message}`));
    });
  });
}

async function updateNodeStatus(
  executionId: string,
  nodeId: string,
  status: string,
  progress: number,
  outputData?: unknown,
  outputUrls?: string[],
  error?: string,
) {
  const execution = await db.execution.findUnique({
    where: { id: executionId },
  });
  if (!execution) return;

  const nodeResults = (execution.nodeResults as Record<string, any>) ?? {};
  nodeResults[nodeId] = {
    nodeId,
    status,
    progress,
    ...(outputData ? { outputData } : {}),
    ...(outputUrls ? { outputUrls } : {}),
    ...(error ? { error } : {}),
    ...(status === "running" ? { startedAt: new Date().toISOString() } : {}),
    ...(status === "completed" || status === "failed"
      ? { completedAt: new Date().toISOString() }
      : {}),
  };

  const allDone = Object.values(nodeResults).every(
    (r: any) => r.status === "completed" || r.status === "failed",
  );
  const hasFailed = Object.values(nodeResults).some(
    (r: any) => r.status === "failed",
  );

  await db.execution.update({
    where: { id: executionId },
    data: {
      nodeResults,
      status: allDone ? (hasFailed ? "failed" : "completed") : "running",
      ...(allDone ? { completedAt: new Date() } : {}),
    },
  });
}
