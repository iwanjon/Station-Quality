/** Saves `url` (object URL, data URL or file path) as `fileName` through a temporary link. */
export const downloadUrl = (url: string, fileName: string) => {
  const link = document.createElement("a");
  link.setAttribute("href", url);
  link.setAttribute("download", fileName);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
};

export const downloadCsv = (content: string, fileName: string) => {
  const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
  downloadUrl(URL.createObjectURL(blob), fileName);
};
