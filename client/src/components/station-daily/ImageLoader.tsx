import { useState, useEffect } from 'react';
import axiosServer from "../../utilities/AxiosServer";

export const ImageLoader = ({ srcUrl, alt }: { srcUrl: string; alt: string }) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(false);
    setObjectUrl(null);
    let isMounted = true;

    const fetchImage = async () => {
      try {
        const response = await axiosServer.get(srcUrl, {
          responseType: 'blob',
        });

        if (isMounted) {
          const url = URL.createObjectURL(response.data);
          setObjectUrl(url);
          setLoading(false);
        }
      } catch (err) {
        if (isMounted) {
          console.error("Gagal fetch gambar:", err);
          setError(true);
          setLoading(false);
        }
      }
    };

    if (srcUrl) {
      fetchImage();
    }

    return () => {
      isMounted = false;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [srcUrl]);

  if (error) return <div className="text-red-500 text-xs p-2">Gagal memuat gambar.</div>;
  if (loading) return <div className="text-gray-500 text-sm p-2">Memuat gambar...</div>;
  return objectUrl ? <img src={objectUrl} alt={alt} className="w-full h-full object-contain" /> : null;
};
