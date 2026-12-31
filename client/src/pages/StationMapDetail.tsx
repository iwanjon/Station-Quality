import { useState, useEffect, useCallback } from "react";
import { useParams, useNavigate, useLocation, Link } from "react-router-dom";
import MainLayout from "../layouts/MainLayout";
import { MapContainer, Marker, Popup } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import marker2x from "leaflet/dist/images/marker-icon-2x.png";
import marker from "leaflet/dist/images/marker-icon.png";
import markerShadow from "leaflet/dist/images/marker-shadow.png";
import {
  ChevronLeft,
  MapPin,
  ChevronDown,
  Edit,
  Camera,
  Upload,
  MoreVertical,
  Download,
  Trash2,
  FileText,
  Pencil,
  Save,
  X,
} from "lucide-react";
import axiosServer from "../utilities/AxiosServer";
import EditStationModal from "../components/EditStationModal";
import PhotoUpload from "../components/PhotoUpload";
import DocumentUploadModal from "../components/DocumentUploadModal";
import { triangleIcon } from "../utilities/mapIcons";
import { OsmTileLayer } from "../components/map/OsmTileLayer";
import { getPhotoArray, getPhotoUrl } from "../utilities/photos";
import { usePermission } from "../hooks/usePermission";

type MetadataFormat = "sc3ml" | "stationxml";
const METADATA_LABEL: Record<MetadataFormat, string> = { sc3ml: "SC3ML", stationxml: "FDSNXML" };

/** The server's message from a failed blob request (its JSON body arrives as a Blob). */
const metadataErrorMessage = async (err: unknown, format: MetadataFormat): Promise<string> => {
  const fallback = `${METADATA_LABEL[format]} download failed.`;
  const response = (err as { response?: { status?: number; data?: unknown } })?.response;
  if (!response) return `${fallback} The server did not answer.`;
  if (response.status === 404) return "The metadata server has no file for this station.";
  if (response.status === 504) return `${fallback} The metadata service took too long.`;
  try {
    const text = response.data instanceof Blob ? await response.data.text() : "";
    const message = (JSON.parse(text) as { message?: string }).message;
    if (message) return `${fallback} ${message}`;
  } catch {
    // not JSON
  }
  return fallback;
};

// Define StationData interface
interface StationData {
  [key: string]: string | number | null | undefined;
}

// Define interfaces
interface Stasiun {
  kode_stasiun: string;
  net: string;
  // Add other station properties as needed
}

interface StationHistory {
  history_id: number;
  stasiun_id: number;
  kode_stasiun: string;
  net: string;
  channel: string;
  sensor_name: string | null;
  digitizer_name: string | null;
  total_gain: number | null;
  input_unit: string | null;
  sampling_rate: number | null;
  start_date: string | null;
  end_date: string | null;
  paz: Record<string, unknown> | null;
  status: boolean;
  created_at: string;
}

interface DocumentItem {
  id: number;
  fileName: string;
  description: string;
  uploadedAt: string;
}

// Fix Leaflet default markers
// eslint-disable-next-line @typescript-eslint/no-explicit-any
delete (L.Icon.Default.prototype as any)._getIconUrl;

L.Icon.Default.mergeOptions({
  iconRetinaUrl: marker2x,
  iconUrl: marker,
  shadowUrl: markerShadow,
});

// Function to get color based on station status
const getColorByStatus = (): string => {
  return '#6b7280'; // gray for all stations
};

// Tipe data station (sama dengan StationMap)
interface Stasiun {
  stasiun_id: number;
  net: string;
  kode_stasiun: string;
  lintang: number;
  bujur: number;
  elevasi: number;
  lokasi: string;
  provinsi: string;
  provinsi_id: number;
  upt_penanggung_jawab: string;
  upt_id: number;
  status: string;
  tahun_instalasi: number;
  jaringan: string;
  jaringan_id: number;
  prioritas: string;
  keterangan: string | null;
  accelerometer: string;
  digitizer_komunikasi: string;
  tipe_shelter: string | null;
  lokasi_shelter: string;
  penjaga_shelter: string;
  kondisi_shelter: string;
  assets_shelter: string;
  access_shelter: string;
  photo_shelter: string | null;
  penggantian_terakhir_alat: string | null;
  updated_at: string;
}

/** What each edit popup offers. The "site" one covers everything under Station Information. */
const EDIT_SECTIONS: Record<string, { title: string; fields: string[] }> = {
  site: {
    title: "Edit Station Information",
    fields: [
      "net", "lokasi", "provinsi", "lintang", "bujur", "elevasi", "tahun_instalasi",
      "jaringan", "upt_penanggung_jawab", "status", "prioritas", "keterangan",
    ],
  },
  // No button opens these two yet.
  location: {
    title: "Edit Location Information",
    fields: ["lokasi", "provinsi", "keterangan", "access_shelter"],
  },
  shelter: {
    title: "Edit Shelter Information",
    fields: [
      "tipe_shelter", "accelerometer", "digitizer_komunikasi", "lokasi_shelter",
      "penjaga_shelter", "assets_shelter", "kondisi_shelter",
    ],
  },
};

const StationMapDetail = () => {
  const { stationCode } = useParams<{ stationCode: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const [station, setStation] = useState<Stasiun | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [stations, setStations] = useState<Stasiun[]>([]);
  const [stationsLoading, setStationsLoading] = useState(true);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [stationHistory, setStationHistory] = useState<StationHistory[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editingSection, setEditingSection] = useState<string>('');
  const [photoModalOpen, setPhotoModalOpen] = useState(false);
  const [selectedPhoto, setSelectedPhoto] = useState<string | null>(null);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [stationSearch, setStationSearch] = useState("");

  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [documentsLoading, setDocumentsLoading] = useState(true);
  const [documentsError, setDocumentsError] = useState<string | null>(null);
  const [documentUploadModalOpen, setDocumentUploadModalOpen] = useState(false);
  const [documentActionMenuId, setDocumentActionMenuId] = useState<number | null>(null);
  const [editingDocumentId, setEditingDocumentId] = useState<number | null>(null);
  const [editingDescription, setEditingDescription] = useState("");
  const [savingDocumentId, setSavingDocumentId] = useState<number | null>(null);
  const [deleteConfirmationDocument, setDeleteConfirmationDocument] =
    useState<DocumentItem | null>(null);
  const [deletingDocumentId, setDeletingDocumentId] = useState<number | null>(null);
  const [metadataDownloading, setMetadataDownloading] = useState<MetadataFormat | null>(null);
  const [metadataError, setMetadataError] = useState<string | null>(null);

  // Editing controls are shown only to roles the server would let through
  const canEditStation = usePermission("station:update");
  const canUploadPhoto = usePermission("station_photo:upload");
  const canDeletePhoto = usePermission("station_photo:delete");
  const canUploadDocument = usePermission("station_document:upload");
  const canEditDocument = usePermission("station_document:update");
  const canDeleteDocument = usePermission("station_document:delete");

  const fetchStationDetail = useCallback(async () => {
    if (!stationCode) return;

    try {
      setLoading(true);
      // Fetch detail station berdasarkan kode
      const response = await axiosServer.get(`/api/stasiun/bycode?code=${stationCode}`);
      setStation(response.data.data);
    } catch (err) {
      console.error('Error fetching station detail:', err);
      setError('Failed to load station detail');
    } finally {
      setLoading(false);
    }
  }, [stationCode]);

  const fetchStations = useCallback(async () => {
    try {
      setStationsLoading(true);
      const response = await axiosServer.get('/api/stasiun/codes');
      if (response.data.success) {
        const stationList: Stasiun[] = response.data.data.map((item: { kode_stasiun: string }) => ({
          kode_stasiun: item.kode_stasiun
        } as Stasiun));
        setStations(stationList);
      }
    } catch (error) {
      console.error('Error fetching stations:', error);
      // Fallback: create station from current stationCode
      const fallbackStation: Stasiun = {
        kode_stasiun: stationCode!
      } as Stasiun;
      setStations([fallbackStation]);
    } finally {
      setStationsLoading(false);
    }
  }, [stationCode]);

  const handleStationSelect = (selectedStationCode: string) => {
    setDropdownOpen(false);
    setStationSearch("");
    navigate(`/station-map/${selectedStationCode}`);
  };

  const getCurrentStationName = () => {
    const currentStation = stations.find(station => station.kode_stasiun === stationCode);
    return currentStation ? currentStation.kode_stasiun : stationCode;
  };

  const filteredStations = stations.filter((station) =>
    station.kode_stasiun
      .toLowerCase()
      .includes(stationSearch.trim().toLowerCase())
  );

  const fetchStationHistory = useCallback(async () => {
    if (!stationCode) return;

    try {
      setHistoryLoading(true);
      const response = await axiosServer.get(`/api/station-history/bycode?code=${stationCode}`);
      if (response.data.success) {
        setStationHistory(response.data.data);
      }
    } catch (err) {
      console.error('Error fetching station history:', err);
    } finally {
      setHistoryLoading(false);
    }
  }, [stationCode]);

  const getApiErrorMessage = (err: unknown, fallback: string): string => {
    if (
      typeof err === "object" &&
      err !== null &&
      "response" in err
    ) {
      const response = (
        err as {
          response?: {
            data?: {
              message?: string;
              error?: string;
            };
          };
        }
      ).response;

      const message = response?.data?.message || response?.data?.error;

      if (message) {
        return message;
      }
    }

    if (err instanceof Error && err.message) {
      return err.message;
    }

    return fallback;
  };

  const fetchDocuments = useCallback(async () => {
    if (!stationCode) {
      setDocuments([]);
      setDocumentsLoading(false);
      return;
    }

    try {
      setDocumentsLoading(true);
      setDocumentsError(null);

      const response = await axiosServer.get(
        `/api/stasiun/${encodeURIComponent(stationCode)}/documents`
      );

      const responseData = response.data?.data ?? response.data;
      const documentData = Array.isArray(responseData)
        ? responseData
        : [];

      const mappedDocuments: DocumentItem[] = documentData.map(
        (document: {
          document_id: number;
          file_name: string;
          description: string | null;
          uploaded_at: string;
        }) => ({
          id: document.document_id,
          fileName: document.file_name,
          description: document.description || "",
          uploadedAt: document.uploaded_at,
        })
      );

      setDocuments(mappedDocuments);
    } catch (err) {
      console.error("Error fetching documents:", err);
      setDocuments([]);
      setDocumentsError(
        getApiErrorMessage(err, "Gagal memuat dokumen.")
      );
    } finally {
      setDocumentsLoading(false);
    }
  }, [stationCode]);

  useEffect(() => {
    // Cek apakah data station dikirim melalui state navigation
    const stationData = location.state?.station as Stasiun;

    if (stationData) {
      setStation(stationData);
      setLoading(false);
    } else if (stationCode) {
      // Jika tidak ada data di state, fetch berdasarkan stationCode
      fetchStationDetail();
    } else {
      setError("Station code not provided");
      setLoading(false);
    }
  }, [stationCode, location.state, fetchStationDetail]);

  useEffect(() => {
    fetchStations();
  }, [fetchStations]);

  useEffect(() => {
    if (stationCode && station) {
      fetchStationHistory();
    }
  }, [stationCode, station, fetchStationHistory]);

  useEffect(() => {
    fetchDocuments();
  }, [fetchDocuments]);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownOpen && !(event.target as Element).closest('.relative')) {
        setDropdownOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [dropdownOpen]);

  const handleEditSuccess = useCallback(async (updatedData: StationData) => {
    console.log('✅ Update successful, received data:', updatedData);
    console.log('🔄 Refreshing station data...');

    if (!station?.kode_stasiun) {
      console.error('❌ Station code not available for refresh');
      return;
    }

    try {
      // Fetch fresh data from server
      const response = await axiosServer.get(`/api/stasiun/bycode?code=${station.kode_stasiun}`);
      console.log('📡 Server response:', response.data);

      if (response.data.success && response.data.data) {
        console.log('📦 Setting new station data:', response.data.data);
        console.log('🔄 Previous station state:', station);

        // Update station state with fresh data
        setStation(prevStation => {
          const newData = { ...response.data.data };
          console.log('🔄 Updating station from:', prevStation, 'to:', newData);
          return newData;
        });

        console.log('🔄 Data refreshed successfully');

        // Verify the update after a short delay
        setTimeout(() => {
          console.log('🔍 Verification - Current station state:', station);
        }, 100);

      } else {
        console.error('❌ Invalid response format:', response.data);
      }
    } catch (error) {
      console.error('❌ Failed to refresh data:', error);
    }

    setEditModalOpen(false);
    setEditingSection('');

    // Delay alert to ensure state update is complete
    setTimeout(() => {
      alert('Station data updated successfully!');
    }, 200);
  }, [station]);

  const handleEditClick = (section: string) => {
    setEditingSection(section);
    setEditModalOpen(true);
  };

  // Helper functions for photo handling


  const formatDocumentDate = (date: string) => {
    return new Date(date).toLocaleDateString("id-ID", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  };

  const handleDocumentUpload = async (file: File, description: string) => {
    if (!stationCode) {
      throw new Error("Station code tidak tersedia.");
    }

    setDocumentsError(null);

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("description", description);

      await axiosServer.post(
        `/api/stasiun/${encodeURIComponent(stationCode)}/documents`,
        formData,
        {
          headers: {
            "Content-Type": "multipart/form-data",
          },
        }
      );

      await fetchDocuments();
    } catch (err) {
      console.error("Error uploading document:", err);

      const message = getApiErrorMessage(
        err,
        "Gagal mengunggah dokumen."
      );

      setDocumentsError(message);
      throw new Error(message);
    }
  };

  const handleStartDescriptionEdit = (document: DocumentItem) => {
    setDocumentActionMenuId(null);
    setEditingDocumentId(document.id);
    setEditingDescription(document.description);
    setDocumentsError(null);
  };

  const handleCancelDescriptionEdit = () => {
    if (savingDocumentId !== null) return;

    setEditingDocumentId(null);
    setEditingDescription("");
  };

  const handleSaveDescription = async (documentId: number) => {
    if (!stationCode) {
      setDocumentsError("Station code tidak tersedia.");
      return;
    }

    setDocumentsError(null);
    setSavingDocumentId(documentId);

    try {
      await axiosServer.patch(
        `/api/stasiun/${encodeURIComponent(stationCode)}/documents/${documentId}`,
        {
          description: editingDescription.trim(),
        },
        {
          headers: {
            "Content-Type": "application/json",
          },
        }
      );

      await fetchDocuments();

      setEditingDocumentId(null);
      setEditingDescription("");
    } catch (err) {
      console.error("Error updating document description:", err);

      setDocumentsError(
        getApiErrorMessage(
          err,
          "Gagal menyimpan deskripsi dokumen."
        )
      );
    } finally {
      setSavingDocumentId(null);
    }
  };

  const handleDocumentDownload = async (documentItem: DocumentItem) => {
    if (!stationCode) {
      setDocumentsError("Station code tidak tersedia.");
      return;
    }

    setDocumentActionMenuId(null);
    setDocumentsError(null);

    try {
      const response = await axiosServer.get(
        `/api/stasiun/${encodeURIComponent(stationCode)}/documents/${documentItem.id}/download`,
        {
          responseType: "blob",
        }
      );

      const blob =
        response.data instanceof Blob
          ? response.data
          : new Blob([response.data]);

      const blobUrl = window.URL.createObjectURL(blob);

      const link = window.document.createElement("a");
      link.href = blobUrl;
      link.download = documentItem.fileName;
      window.document.body.appendChild(link);
      link.click();
      link.remove();

      window.URL.revokeObjectURL(blobUrl);
    } catch (err) {
      console.error("Error downloading document:", err);

      setDocumentsError(
        getApiErrorMessage(
          err,
          "Gagal mengunduh dokumen."
        )
      );
    }
  };

  // SC3ML is the station's metadata file as the BMKG server sends it; FDSN StationXML is converted
  // from it by history_app (a few seconds).
  // Opens the file in a new tab. The tab is opened at the click, before the request: a tab opened
  // after waiting for the answer would be stopped by the pop-up blocker.
  const handleMetadataOpen = async (format: MetadataFormat) => {
    if (!stationCode || metadataDownloading) return;
    setMetadataDownloading(format);
    setMetadataError(null);
    const tab = window.open("", "_blank");
    if (tab) {
      tab.document.title = `${METADATA_LABEL[format]} ${stationCode}`;
      tab.document.body.textContent = `Loading the ${METADATA_LABEL[format]} metadata of ${stationCode}...`;
    }
    try {
      const response = await axiosServer.get(
        `/api/station-history/metadata/${encodeURIComponent(stationCode)}/${format}`,
        { responseType: "blob", timeout: 180000 }
      );
      const blobUrl = URL.createObjectURL(new Blob([response.data as Blob], { type: "application/xml" }));
      if (tab && !tab.closed) tab.location.href = blobUrl;
      else window.open(blobUrl, "_blank");
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60000); // the tab keeps what it has loaded
    } catch (err) {
      tab?.close();
      setMetadataError(await metadataErrorMessage(err, format));
    } finally {
      setMetadataDownloading(null);
    }
  };

  const handleDeleteDocument = (document: DocumentItem) => {
    setDocumentActionMenuId(null);
    setDeleteConfirmationDocument(document);
    setDocumentsError(null);
  };

  const confirmDeleteDocument = async () => {
    if (!deleteConfirmationDocument || !stationCode) return;

    const documentId = deleteConfirmationDocument.id;

    setDeletingDocumentId(documentId);
    setDocumentsError(null);

    try {
      await axiosServer.delete(
        `/api/stasiun/${encodeURIComponent(stationCode)}/documents/${documentId}`
      );

      await fetchDocuments();

      setDeleteConfirmationDocument(null);
    } catch (err) {
      console.error("Error deleting document:", err);

      setDocumentsError(
        getApiErrorMessage(
          err,
          "Gagal menghapus dokumen."
        )
      );
    } finally {
      setDeletingDocumentId(null);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col bg-gray-50">
        <MainLayout>
          <div className="flex items-center justify-center h-64">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
          </div>
        </MainLayout>
      </div>
    );
  }

  if (error || !station) {
    return (
      <div className="min-h-screen flex flex-col bg-gray-50">
        <MainLayout>
          <div className="mb-4">
            <div className="bg-white rounded-xl shadow p-6">
              <div className="flex items-center justify-between mb-4">
                <button
                  onClick={() => navigate('/station-map')}
                  className="flex items-center gap-2 text-blue-600 hover:text-blue-800 transition-colors"
                >
                  <ChevronLeft size={20} />
                  Back to Station Map
                </button>
              </div>
              <div className="text-center py-12">
                <p className="text-red-600 text-lg">{error || 'Station not found'}</p>
              </div>
            </div>
          </div>
        </MainLayout>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-gray-50">
      <MainLayout>
        <div className="mb-6">
          {/* Header */}
          <div className="bg-white rounded-xl shadow p-6 mb-6">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
              {/* Station Selector */}
              <div className="flex items-center gap-3">
                <h1 className="text-2xl font-bold text-gray-800">Station:</h1>
                <div className="relative">
                  <button
                    onClick={() => setDropdownOpen(!dropdownOpen)}
                    className="flex items-center gap-2 bg-gray-50 border border-gray-300 rounded-lg px-3 py-2 hover:bg-gray-100 transition-colors min-w-[180px]"
                  >
                    <span className="text-gray-700 text-sm">
                      {stationsLoading ? 'Loading...' : getCurrentStationName()}
                    </span>
                    <ChevronDown size={14} className={`text-gray-500 transition-transform ${dropdownOpen ? 'rotate-180' : ''}`} />
                  </button>

                  {dropdownOpen && (
                    <div className="absolute top-full left-0 mt-1 bg-white border border-gray-300 rounded-lg shadow-lg z-10 min-w-[220px]">
                      <div className="p-2 border-b border-gray-200">
                        <input
                          type="text"
                          placeholder="Search station..."
                          value={stationSearch}
                          onChange={(e) => setStationSearch(e.target.value)}
                          className="w-full px-2 py-1.5 text-sm border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                      <div className="max-h-60 overflow-y-auto">
                        {filteredStations.map((station) => (
                          <button
                            key={station.kode_stasiun}
                            onClick={() => handleStationSelect(station.kode_stasiun)}
                            className="w-full text-left px-3 py-2 text-sm hover:bg-gray-100 transition-colors"
                          >
                            {station.kode_stasiun}
                          </button>
                        ))}
                        {filteredStations.length === 0 && (
                          <div className="px-3 py-2 text-sm text-gray-500">
                            No stations found
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Back button */}
              <button
                onClick={() => navigate('/station-map')}
                className="flex items-center gap-2 text-blue-600 hover:text-blue-800 transition-colors"
              >
                <ChevronLeft size={20} />
                Back to Station Map
              </button>
            </div>
          </div>

          {/* Station Information */}
          <div className="bg-white p-4 sm:p-6 rounded-2xl shadow-md mb-6">
            {/* Station Information Header */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5">
              <h2 className="text-xl font-bold text-gray-800">
                Station Information
              </h2>

              {canEditStation && (
                <button
                  type="button"
                  onClick={() => handleEditClick('site')}
                  className="inline-flex items-center justify-center gap-2 px-3 py-2 text-sm text-blue-600 hover:text-blue-800 hover:bg-blue-50 rounded-lg transition-colors"
                >
                  <Edit size={16} />
                  Edit
                </button>
              )}
            </div>

            {/* Station Information and Location Map Layout */}
            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.25fr)_minmax(280px,0.85fr)] gap-6 items-start">
              {/* Station Information Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-4 min-w-0">
                <div className="min-w-0">
                  <p className="text-sm text-gray-500">Station Code</p>
                  <p className="font-medium text-gray-800 break-words">
                    {station.kode_stasiun}
                  </p>
                </div>

                <div className="min-w-0">
                  <p className="text-sm text-gray-500">Network</p>
                  <p className="font-medium text-gray-800 break-words">
                    {station.net}
                  </p>
                </div>

                <div className="min-w-0">
                  <p className="text-sm text-gray-500">Location</p>
                  <p className="font-medium text-gray-800 break-words">
                    {station.lokasi}
                  </p>
                </div>

                <div className="min-w-0">
                  <p className="text-sm text-gray-500">Province</p>
                  <p className="font-medium text-gray-800 break-words">
                    {station.provinsi}
                  </p>
                </div>

                <div className="min-w-0">
                  <p className="text-sm text-gray-500">Latitude</p>
                  <p className="font-medium text-gray-800 break-words">
                    {station.lintang}
                  </p>
                </div>

                <div className="min-w-0">
                  <p className="text-sm text-gray-500">Longitude</p>
                  <p className="font-medium text-gray-800 break-words">
                    {station.bujur}
                  </p>
                </div>

                <div className="min-w-0">
                  <p className="text-sm text-gray-500">Elevation</p>
                  <p className="font-medium text-gray-800 break-words">
                    {station.elevasi}
                  </p>
                </div>

                <div className="min-w-0">
                  <p className="text-sm text-gray-500">Installation Year</p>
                  <p className="font-medium text-gray-800 break-words">
                    {station.tahun_instalasi}
                  </p>
                </div>

                <div className="min-w-0">
                  <p className="text-sm text-gray-500">Network Type</p>
                  <p className="font-medium text-gray-800 break-words">
                    {station.jaringan}
                  </p>
                </div>

                <div className="min-w-0">
                  <p className="text-sm text-gray-500">PIC UPT</p>
                  <p className="font-medium text-gray-800 break-words">
                    {station.upt_penanggung_jawab}
                  </p>
                </div>

                <div className="min-w-0">
                  <p className="text-sm text-gray-500">Status</p>
                  <p className="font-medium text-gray-800 break-words">
                    {station.status}
                  </p>
                </div>

                <div className="min-w-0">
                  <p className="text-sm text-gray-500">Priority</p>
                  <p className="font-medium text-gray-800 break-words">
                    {station.prioritas}
                  </p>
                </div>

                <div className="sm:col-span-2 min-w-0">
                  <p className="text-sm text-gray-500">Description</p>
                  <p className="font-medium text-gray-800 break-words">
                    {station.keterangan || '-'}
                  </p>
                </div>
              </div>

              {/* Location Map */}
              <div className="min-w-0">
                <h3 className="text-lg font-semibold mb-3 text-gray-700">
                  Location Map
                </h3>

                <div className="h-64 sm:h-72 lg:h-80 rounded-lg overflow-hidden border border-gray-300">
                  {station.lintang &&
                  station.bujur &&
                  !isNaN(station.lintang) &&
                  !isNaN(station.bujur) ? (
                    <MapContainer
                      center={[station.lintang, station.bujur]}
                      zoom={17}
                      style={{ height: '100%', width: '100%' }}
                    >
                      <OsmTileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' />

                      <Marker
                        position={[station.lintang, station.bujur]}
                        icon={triangleIcon(getColorByStatus())}
                      >
                        <Popup>
                          <div className="text-center">
                            <h3 className="font-semibold">
                              {station.kode_stasiun}
                            </h3>
                            <p className="text-sm text-gray-600">
                              {station.lokasi}
                            </p>
                            <p className="text-sm text-gray-600">
                              {station.provinsi}
                            </p>
                          </div>
                        </Popup>
                      </Marker>
                    </MapContainer>
                  ) : (
                    <div className="h-full flex items-center justify-center bg-gray-100">
                      <div className="text-center">
                        <div className="text-gray-400 mb-2">
                          <MapPin size={40} className="mx-auto" />
                        </div>
                        <p className="text-gray-500">Loading map...</p>
                        <p className="text-sm text-gray-400">
                          Coordinates not available
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                {/* Google Maps Link */}
                <div className="mt-3 flex justify-end">
                  {station.lintang &&
                  station.bujur &&
                  !isNaN(station.lintang) &&
                  !isNaN(station.bujur) ? (
                    <a
                      href={`https://www.google.com/maps?q=${station.lintang},${station.bujur}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-2 px-3 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors"
                    >
                      <MapPin size={16} />
                      Open in Google Maps
                    </a>
                  ) : (
                    <button
                      type="button"
                      disabled
                      className="inline-flex items-center justify-center gap-2 px-3 py-2 bg-gray-400 text-white text-sm font-medium rounded-lg cursor-not-allowed"
                    >
                      <MapPin size={16} />
                      Open in Google Maps
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Equipment Details */}
          <div className="bg-white p-6 rounded-2xl shadow-md mb-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-bold text-gray-800">Equipment Details</h2>
              <Link
                to={`/station-history/${stationCode}`}
                className="text-sm text-blue-600 hover:text-blue-800"
              >
                View Station History
              </Link>
            </div>

            {historyLoading ? (
              <div className="flex items-center justify-center py-8">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
              </div>
            ) : stationHistory.length === 0 ? (
              <div className="text-center py-8 text-gray-500">
                No equipment history available
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr className="bg-gray-50">
                      <th className="border border-gray-200 px-3 py-2 text-left">Station Code</th>
                      <th className="border border-gray-200 px-3 py-2 text-left">Channel</th>
                      <th className="border border-gray-200 px-3 py-2 text-left">Sensor Name</th>
                      <th className="border border-gray-200 px-3 py-2 text-left">Digitizer Name</th>
                      <th className="border border-gray-200 px-3 py-2 text-left">Total Gain</th>
                      <th className="border border-gray-200 px-3 py-2 text-left">Input Unit</th>
                      <th className="border border-gray-200 px-3 py-2 text-left">Sampling Rate</th>
                      <th className="border border-gray-200 px-3 py-2 text-left">Last Updated</th>
                    </tr>
                  </thead>
                  <tbody>
                    {['SHE', 'SHN', 'SHZ'].map(channel => {
                      const history = stationHistory.find(h => h.channel === channel);
                      if (!history) return null;
                      return (
                        <tr key={channel}>
                          <td className="border border-gray-200 px-3 py-2">{history.kode_stasiun}</td>
                          <td className="border border-gray-200 px-3 py-2 font-medium">{history.channel}</td>
                          <td className="border border-gray-200 px-3 py-2">{history.sensor_name || '-'}</td>
                          <td className="border border-gray-200 px-3 py-2">{history.digitizer_name || '-'}</td>
                          <td className="border border-gray-200 px-3 py-2">{history.total_gain ?? '-'}</td>
                          <td className="border border-gray-200 px-3 py-2">{history.input_unit || '-'}</td>
                          <td className="border border-gray-200 px-3 py-2">{history.sampling_rate ?? '-'}</td>
                          <td className="border border-gray-200 px-3 py-2">
                            {history.created_at
                              ? new Date(history.created_at).toLocaleDateString('id-ID')
                              : '-'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-2">
              {(["sc3ml", "stationxml"] as const).map((format) => (
                <button
                  key={format}
                  type="button"
                  className="px-3 py-2 text-sm border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-60 disabled:cursor-wait"
                  disabled={metadataDownloading !== null}
                  title={`Open the ${METADATA_LABEL[format]} metadata of ${stationCode} in a new tab`}
                  onClick={() => handleMetadataOpen(format)}
                >
                  {metadataDownloading === format ? "Loading..." : METADATA_LABEL[format]}
                </button>
              ))}
              {metadataError && (
                <span role="alert" className="text-sm text-red-600">
                  {metadataError}
                </span>
              )}
            </div>
          </div>

          {/* Site Photo */}
          <div className="bg-white p-6 rounded-2xl shadow-md mb-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-bold text-gray-800">Site Photo</h2>
              {(canUploadPhoto || canDeletePhoto) && (
                <button
                  onClick={() => setPhotoModalOpen(true)}
                  className="flex items-center gap-2 text-sm text-blue-600 hover:text-blue-800"
                >
                  <Camera size={16} />
                  Manage Photos
                </button>
              )}
            </div>

            {station.photo_shelter ? (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {getPhotoArray(station.photo_shelter)
                  .slice(0, 4)
                  .map((photoPath, index) => (
                    <button
                      key={photoPath}
                      type="button"
                      onClick={() => setSelectedPhoto(photoPath)}
                      className="relative h-40 rounded-lg border border-gray-300 bg-gray-100 overflow-hidden hover:ring-2 hover:ring-blue-500 transition-all"
                    >
                      <img
                        src={getPhotoUrl(photoPath)}
                        alt={`Site photo ${index + 1}`}
                        className="w-full h-full object-contain"
                        onError={(e) => {
                          console.error("Failed to load image:", photoPath);
                          e.currentTarget.src = "/placeholder-image.png";
                        }}
                      />
                    </button>
                  ))}

                {getPhotoArray(station.photo_shelter).length > 4 && (
                  <button
                    type="button"
                    onClick={() => setGalleryOpen(true)}
                    className="flex items-center justify-center w-full h-32 bg-gray-200 rounded-lg border border-gray-300 hover:bg-gray-300 transition-colors"
                  >
                    <span className="text-sm text-gray-600 font-medium">
                      +{getPhotoArray(station.photo_shelter).length - 4} foto lainnya
                    </span>
                  </button>
                )}
              </div>
            ) : (
              <div className="text-center py-8 text-gray-500">
                <Camera size={48} className="mx-auto mb-3 text-gray-300" />
                <p className="text-sm">No photos uploaded yet</p>
                <p className="text-xs text-gray-400 mt-1">
                  Click "Manage Photos" to add photos
                </p>
              </div>
            )}
          </div>

          {/* Photo Gallery */}
          {galleryOpen && (
            <div
              className="fixed inset-0 z-[900] flex items-center justify-center bg-black/70 p-4"
              onClick={() => setGalleryOpen(false)}
            >
              <div
                className="bg-white rounded-xl shadow-xl w-full max-w-5xl max-h-[90vh] overflow-y-auto"
                onClick={(event) => event.stopPropagation()}
              >
                <div className="flex items-center justify-between p-4 border-b border-gray-200">
                  <div>
                    <h3 className="text-lg font-semibold text-gray-800">
                      Site Photo Gallery
                    </h3>
                    <p className="text-sm text-gray-500">
                      {getPhotoArray(station.photo_shelter).length} photos
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setGalleryOpen(false)}
                    className="w-10 h-10 flex items-center justify-center rounded-full bg-gray-100 text-gray-700 hover:bg-gray-200 transition-colors text-2xl leading-none"
                    aria-label="Close photo gallery"
                  >
                    ×
                  </button>
                </div>

                <div className="p-4">
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                    {getPhotoArray(station.photo_shelter).map((photoPath, index) => (
                      <button
                        key={photoPath}
                        type="button"
                        onClick={() => {
                          setGalleryOpen(false);
                          setSelectedPhoto(photoPath);
                        }}
                        className="relative h-40 rounded-lg border border-gray-300 bg-gray-100 overflow-hidden hover:ring-2 hover:ring-blue-500 transition-all"
                      >
                        <img
                          src={getPhotoUrl(photoPath)}
                          alt={`Site photo ${index + 1}`}
                          className="w-full h-full object-contain"
                          onError={(e) => {
                            console.error("Failed to load image:", photoPath);
                            e.currentTarget.src = "/placeholder-image.png";
                          }}
                        />
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Photo Lightbox */}
          {selectedPhoto && (
            <div
              className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/80 p-4"
              onClick={() => setSelectedPhoto(null)}
            >
              <button
                type="button"
                onClick={() => setSelectedPhoto(null)}
                className="absolute top-4 right-4 w-10 h-10 flex items-center justify-center rounded-full bg-white/90 text-gray-800 hover:bg-white text-2xl leading-none shadow-lg"
                aria-label="Close photo viewer"
              >
                ×
              </button>

              <img
                src={getPhotoUrl(selectedPhoto)}
                alt="Full-size site photo"
                className="max-w-full max-h-full object-contain"
                onClick={(event) => event.stopPropagation()}
                onError={(e) => {
                  console.error("Failed to load image:", selectedPhoto);
                  e.currentTarget.src = "/placeholder-image.png";
                }}
              />
            </div>
          )}

          {/* Bagian 4: Documents */}
          <div className="bg-white p-6 rounded-2xl shadow-md mb-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-bold text-gray-800">Documents</h2>

              {canUploadDocument && (
                <button
                  type="button"
                  onClick={() => {
                    setDocumentsError(null);
                    setDocumentUploadModalOpen(true);
                  }}
                  className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors"
                >
                  <Upload size={16} />
                  + Upload Dokumen
                </button>
              )}
            </div>

            {documentsError && (
              <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
                {documentsError}
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full border border-gray-300 text-sm">
                <thead>
                  <tr className="bg-gray-50">
                    <th className="px-3 py-2 font-medium border-r border-gray-300 text-left">
                      Nama File
                    </th>
                    <th className="px-3 py-2 font-medium border-r border-gray-300 text-left">
                      Deskripsi
                    </th>
                    <th className="px-3 py-2 font-medium border-r border-gray-300 text-left">
                      Tanggal Upload
                    </th>
                    <th className="px-3 py-2 font-medium text-left w-24">
                      Aksi
                    </th>
                  </tr>
                </thead>

                <tbody>
                  {documentsLoading ? (
                    <tr>
                      <td
                        colSpan={4}
                        className="px-3 py-8 text-center text-gray-500"
                      >
                        <div className="flex items-center justify-center gap-2">
                          <div className="h-4 w-4 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
                          Memuat dokumen...
                        </div>
                      </td>
                    </tr>
                  ) : documents.length === 0 ? (
                    <tr>
                      <td
                        colSpan={4}
                        className="px-3 py-10 text-center text-gray-500"
                      >
                        <FileText
                          size={42}
                          className="mx-auto mb-3 text-gray-300"
                        />
                        <p className="text-sm font-medium text-gray-600">
                          Belum ada dokumen
                        </p>
                        <p className="mt-1 text-xs text-gray-400">
                          Upload dokumen untuk menambahkannya ke station.
                        </p>
                      </td>
                    </tr>
                  ) : (
                    documents.map((document) => (
                      <tr
                        key={document.id}
                        className="border-t border-gray-200"
                      >
                        <td className="px-3 py-3 align-top">
                          <div className="flex items-center gap-2">
                            <FileText
                              size={18}
                              className="shrink-0 text-blue-600"
                            />
                            <span className="font-medium text-gray-800">
                              {document.fileName}
                            </span>
                          </div>
                        </td>

                        <td className="px-3 py-3 align-top">
                          {editingDocumentId === document.id ? (
                            <div className="flex min-w-[280px] items-start gap-2">
                              <textarea
                                value={editingDescription}
                                onChange={(event) =>
                                  setEditingDescription(event.target.value)
                                }
                                rows={2}
                                disabled={savingDocumentId === document.id}
                                autoFocus
                                className="w-full resize-none rounded-md border border-gray-300 px-2 py-1.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-gray-100"
                              />

                              <button
                                type="button"
                                onClick={() =>
                                  handleSaveDescription(document.id)
                                }
                                disabled={savingDocumentId === document.id}
                                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-blue-600 text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                                aria-label="Save description"
                              >
                                {savingDocumentId === document.id ? (
                                  <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                                ) : (
                                  <Save size={15} />
                                )}
                              </button>

                              <button
                                type="button"
                                onClick={handleCancelDescriptionEdit}
                                disabled={savingDocumentId === document.id}
                                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-gray-300 text-gray-600 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
                                aria-label="Cancel description edit"
                              >
                                <X size={15} />
                              </button>
                            </div>
                          ) : (
                            <div className="group flex min-h-8 items-center justify-between gap-3">
                              <span className="text-gray-600">
                                {document.description || "-"}
                              </span>

                              {canEditDocument && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleStartDescriptionEdit(document)
                                  }
                                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-gray-400 opacity-0 transition-opacity hover:bg-gray-100 hover:text-blue-600 group-hover:opacity-100"
                                  aria-label={`Edit description of ${document.fileName}`}
                                >
                                  <Pencil size={14} />
                                </button>
                              )}
                            </div>
                          )}
                        </td>

                        <td className="px-3 py-3 align-top text-gray-600">
                          {formatDocumentDate(document.uploadedAt)}
                        </td>

                        <td className="px-3 py-3 align-top">
                          <div className="relative flex justify-end">
                            <button
                              type="button"
                              onClick={() =>
                                setDocumentActionMenuId((currentId) =>
                                  currentId === document.id
                                    ? null
                                    : document.id
                                )
                              }
                              disabled={
                                deletingDocumentId === document.id ||
                                editingDocumentId === document.id
                              }
                              className="flex h-8 w-8 items-center justify-center rounded-md text-gray-500 hover:bg-gray-100 hover:text-gray-700 disabled:cursor-not-allowed disabled:opacity-50"
                              aria-label={`Actions for ${document.fileName}`}
                            >
                              <MoreVertical size={18} />
                            </button>

                            {documentActionMenuId === document.id && (
                              <div className="absolute right-0 top-9 z-20 w-36 overflow-hidden rounded-lg border border-gray-200 bg-white py-1 shadow-lg">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleDocumentDownload(document)
                                  }
                                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50"
                                >
                                  <Download size={15} />
                                  Download
                                </button>

                                {canDeleteDocument && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleDeleteDocument(document)
                                    }
                                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-red-600 hover:bg-red-50"
                                  >
                                    <Trash2 size={15} />
                                    Hapus
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </MainLayout>

      {/* Delete Document Confirmation */}
      {deleteConfirmationDocument && (
        <div
          className="fixed inset-0 z-[1050] flex items-center justify-center bg-black/50 p-4"
          onClick={() => {
            if (!deletingDocumentId) {
              setDeleteConfirmationDocument(null);
            }
          }}
        >
          <div
            className="w-full max-w-md rounded-xl bg-white shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="border-b border-gray-200 px-6 py-4">
              <h2 className="text-lg font-semibold text-gray-800">
                Hapus Dokumen
              </h2>
            </div>

            <div className="px-6 py-5">
              <p className="text-sm leading-6 text-gray-600">
                Apakah Anda yakin ingin menghapus dokumen{" "}
                <span className="font-semibold text-gray-800">
                  "{deleteConfirmationDocument.fileName}"
                </span>
                ?
              </p>
              <p className="mt-2 text-xs text-gray-400">
                Tindakan ini akan menghapus dokumen dari station.
              </p>
            </div>

            <div className="flex justify-end gap-3 border-t border-gray-200 px-6 py-4">
              <button
                type="button"
                onClick={() => setDeleteConfirmationDocument(null)}
                disabled={Boolean(deletingDocumentId)}
                className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Batal
              </button>

              <button
                type="button"
                onClick={confirmDeleteDocument}
                disabled={Boolean(deletingDocumentId)}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {deletingDocumentId
                  ? "Menghapus..."
                  : "Hapus"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Station Modal */}
      {station && (
        <EditStationModal
          isOpen={editModalOpen}
          onClose={() => {
            setEditModalOpen(false);
            setEditingSection('');
          }}
          stationCode={station.kode_stasiun}
          stationData={station as unknown as StationData}
          onSuccess={handleEditSuccess}
          fieldsToEdit={EDIT_SECTIONS[editingSection]?.fields ?? []}
          title={EDIT_SECTIONS[editingSection]?.title ?? "Edit Information"}
        />
      )}

      {/* Photo Upload Modal */}
      {station && (
        <PhotoUpload
          stationCode={station.kode_stasiun}
          currentPhoto={station.photo_shelter}
          canUpload={canUploadPhoto}
          canDelete={canDeletePhoto}
          onPhotoUpdate={(photoPaths) => {
            setStation(prev => prev ? { ...prev, photo_shelter: photoPaths } : null);
          }}
          isModal={true}
          isOpen={photoModalOpen}
          onClose={() => setPhotoModalOpen(false)}
        />
      )}

      {/* Document Upload Modal */}
      <DocumentUploadModal
        isOpen={documentUploadModalOpen}
        onClose={() => setDocumentUploadModalOpen(false)}
        onUpload={handleDocumentUpload}
      />
    </div>
  );
};

export default StationMapDetail;
