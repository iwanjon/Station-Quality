/** `stasiun.photo_shelter` holds comma separated paths. */
export const getPhotoArray = (photoString: string | null): string[] =>
  photoString ? photoString.split(",").filter((p) => p.trim()) : [];

/** Absolute URL of a photo. Uses VITE_SERVER_BASE_URL in development too: /uploads is not proxied. */
export const getPhotoUrl = (photoPath: string) => {
  if (photoPath.startsWith("http")) {
    return photoPath;
  }
  const baseUrl = import.meta.env.VITE_SERVER_BASE_URL || "http://localhost:5000";
  return `${baseUrl}${photoPath}`;
};
