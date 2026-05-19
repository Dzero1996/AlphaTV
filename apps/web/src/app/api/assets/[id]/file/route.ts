import { NextResponse } from "next/server";
import { auth } from "@alphatv/auth";
import { db } from "@alphatv/db";
import fs from "fs/promises";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  const { id } = await params;

  const asset = await db.asset.findFirst({
    where: { id, project: { userId: session.user.id! } },
  });

  if (!asset) {
    return new NextResponse("Not found", { status: 404 });
  }

  try {
    const buffer = await fs.readFile(asset.filePath);
    return new NextResponse(buffer, {
      headers: {
        "Content-Type": asset.mimeType,
        "Content-Length": String(asset.sizeBytes),
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch {
    return new NextResponse("File not found on disk", { status: 404 });
  }
}
