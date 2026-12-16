export function getImageDocuments(documents) {
  return documents.filter((document) => (
    document.mime_type?.startsWith("image/")
    || /\.(jpe?g|png)$/i.test(document.file_name || "")
  ));
}

export function getAdjacentImage(images, currentId, direction) {
  const currentIndex = images.findIndex((document) => document.id === currentId);
  if (currentIndex < 0) return null;
  return images[currentIndex + direction] || null;
}
