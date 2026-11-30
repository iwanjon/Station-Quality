// Recognises raster images by their first bytes. SVG is excluded: it can carry scripts.

const startsWith = (buffer, bytes, offset = 0) =>
  buffer.subarray(offset, offset + bytes.length).equals(Buffer.from(bytes));

// The first extension of each entry is the default one.
const IMAGE_TYPES = [
  { extensions: ['.jpg', '.jpeg'], matches: (b) => startsWith(b, [0xff, 0xd8, 0xff]) },
  { extensions: ['.png'], matches: (b) => startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) },
  { extensions: ['.gif'], matches: (b) => startsWith(b, 'GIF87a') || startsWith(b, 'GIF89a') },
  { extensions: ['.webp'], matches: (b) => startsWith(b, 'RIFF') && startsWith(b, 'WEBP', 8) },
];

/**
 * Extension to store an uploaded image under, chosen from its content.
 * The name's own extension is kept when it agrees with the content.
 * @returns {string|null} null when the content is not an accepted image
 */
export function imageExtension(buffer, originalName) {
  const type = IMAGE_TYPES.find((candidate) => candidate.matches(buffer));
  if (!type) return null;

  const requested = originalName.slice(originalName.lastIndexOf('.')).toLowerCase();
  return type.extensions.includes(requested) ? requested : type.extensions[0];
}
