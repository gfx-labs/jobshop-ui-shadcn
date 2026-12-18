import type { AttachmentContent as WireAttachment } from "./rpc.d.ts";

export interface ComposerAttachment {
  id: string;
  file: File;
  preview?: string;
}

const MAX_FILES = 8;
const MAX_TOTAL_BYTES = 8 * 1024 * 1024;
const MAX_TEXT_BYTES = 2 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/gif"]);

export async function validateAttachments(
  existing: ComposerAttachment[],
  files: File[],
): Promise<void> {
  const totalSize = [...existing.map((a) => a.file), ...files].reduce((acc, f) => acc + f.size, 0);
  if (existing.length + files.length > MAX_FILES || totalSize > MAX_TOTAL_BYTES) {
    throw new Error("Use at most 8 attachments totaling 8 MiB.");
  }
  for (const file of files) {
    if (!file.size) throw new Error("Empty files cannot be attached.");
    if (file.type.startsWith("image/")) {
      if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
        throw new Error("Use PNG, JPEG, or GIF images.");
      }
    } else {
      if (file.size > MAX_TEXT_BYTES) {
        throw new Error("Text documents must be at most 2 MiB.");
      }
      const content = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
      if (content.includes("\0")) {
        throw new Error("Use UTF-8 text documents, not binary files.");
      }
    }
  }
}

export function createAttachment(file: File): ComposerAttachment {
  return {
    id: `${file.name}-${file.size}-${crypto.randomUUID()}`,
    file,
    preview: file.type.startsWith("image/") ? URL.createObjectURL(file) : undefined,
  };
}

export function revokeAttachments(items: ComposerAttachment[]): void {
  for (const item of items) {
    if (item.preview) URL.revokeObjectURL(item.preview);
  }
}

export async function encodeAttachments(items: ComposerAttachment[]): Promise<WireAttachment[]> {
  return Promise.all(
    items.map(async ({ file }) => {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let binary = "";
      for (let i = 0; i < bytes.length; i += 8192) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
      }
      return {
        name: file.name,
        mime_type: file.type.startsWith("image/") ? file.type : "text/plain",
        data: btoa(binary),
      };
    }),
  );
}

export const isLargePaste = (text: string) => text.length > 4000 || text.split("\n").length >= 40;
