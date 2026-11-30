import { useState, useEffect, useId } from "react";
import axiosInstance from "../utilities/AxiosServer";
import { X } from "lucide-react";
import { getDropdownOptions, type DropdownKey } from "../config/dropdownOptions";
import { changedValues, toFormValues, type StationValues } from "../utilities/stationForm";

const LABELS: Record<string, string> = {
  net: "Network",
  lokasi: "Location",
  provinsi: "Province",
  lintang: "Latitude",
  bujur: "Longitude",
  elevasi: "Elevation",
  tahun_instalasi: "Installation Year",
  jaringan: "Network Type",
  upt_penanggung_jawab: "PIC UPT",
  status: "Status",
  prioritas: "Priority",
  keterangan: "Description",
  access_shelter: "Access Shelter",
  tipe_shelter: "Shelter Type",
  accelerometer: "Installation Sensor Type",
  digitizer_komunikasi: "Communication Equipment",
  lokasi_shelter: "Shelter Location",
  penjaga_shelter: "Shelter Guard",
  assets_shelter: "Assets Shelter",
  kondisi_shelter: "Kondisi Shelter",
  penggantian_terakhir_alat: "Last Equipment Replacement",
};

/** Fields chosen from the fixed lists in config/dropdownOptions. */
const DROPDOWN_FIELDS = new Set([
  "net", "status", "prioritas", "accelerometer", "digitizer_komunikasi",
  "tipe_shelter", "lokasi_shelter", "penjaga_shelter", "kondisi_shelter",
]);

/** Fields chosen from names in the database, where a new name may also be typed. */
const REFERENCE_FIELDS = {
  provinsi: { list: "provinces", maxLength: 32 },
  jaringan: { list: "networks", maxLength: 255 },
  upt_penanggung_jawab: { list: "upts", maxLength: 255 },
} as const;

const NUMBER_FIELDS: Record<string, { min?: number; max?: number; step: number | "any" }> = {
  lintang: { min: -90, max: 90, step: "any" },
  bujur: { min: -180, max: 180, step: "any" },
  elevasi: { step: "any" },
  tahun_instalasi: { min: 1900, max: 2100, step: 1 },
};

const TEXTAREA_FIELDS = new Set(["keterangan", "access_shelter", "assets_shelter"]);

// The station needs these to be listed and shown on the map.
const REQUIRED_FIELDS = new Set(["net", "lintang", "bujur", "status"]);

const ADD_NEW = "__add_new__";

const INPUT_CLASS =
  "w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500";

type ReferenceLists = Record<"provinces" | "upts" | "networks", string[]>;

interface FieldProps {
  field: string;
  value: string;
  /** The stored value when the form opened. */
  initialValue: string;
  options: string[];
  onChange: (value: string) => void;
}

const FormField = ({ field, value, initialValue, options, onChange }: FieldProps) => {
  const id = useId();
  const [addingNew, setAddingNew] = useState(false);
  const label = LABELS[field] ?? field;
  const required = REQUIRED_FIELDS.has(field);
  const common = { id, name: field, value, className: INPUT_CLASS, required };

  const renderInput = () => {
    if (DROPDOWN_FIELDS.has(field)) {
      const listed = getDropdownOptions(field as DropdownKey);
      // Keep a stored value that is not in the list, instead of showing the field as empty.
      const unlisted = initialValue && !listed.some((option) => option.value === initialValue);
      return (
        <select {...common} onChange={(e) => onChange(e.target.value)}>
          <option value="">Select {label}</option>
          {unlisted && <option value={initialValue}>{initialValue}</option>}
          {listed.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
      );
    }

    if (field in REFERENCE_FIELDS) {
      const { maxLength } = REFERENCE_FIELDS[field as keyof typeof REFERENCE_FIELDS];
      // A name can be replaced but not removed.
      const mustKeep = Boolean(initialValue);

      if (addingNew) {
        return (
          <div className="space-y-2">
            <input
              {...common}
              type="text"
              required
              maxLength={maxLength}
              onChange={(e) => onChange(e.target.value)}
              placeholder={`Enter new ${label} name`}
            />
            <button
              type="button"
              onClick={() => {
                setAddingNew(false);
                onChange(initialValue);
              }}
              className="text-sm text-blue-600 hover:text-blue-800"
            >
              ← Back to selection
            </button>
          </div>
        );
      }

      return (
        <select
          {...common}
          required={mustKeep}
          onChange={(e) => {
            if (e.target.value === ADD_NEW) {
              setAddingNew(true);
              onChange("");
            } else {
              onChange(e.target.value);
            }
          }}
        >
          <option value="">Select {label}</option>
          {/* Shown before the list has loaded */}
          {initialValue && !options.includes(initialValue) && <option value={initialValue}>{initialValue}</option>}
          {options.map((option) => (
            <option key={option} value={option}>{option}</option>
          ))}
          <option value={ADD_NEW}>+ Add New {label}</option>
        </select>
      );
    }

    if (TEXTAREA_FIELDS.has(field)) {
      return (
        <textarea
          {...common}
          rows={3}
          onChange={(e) => onChange(e.target.value)}
          placeholder={`Enter ${label.toLowerCase()}...`}
        />
      );
    }

    const type = field === "penggantian_terakhir_alat" ? "datetime-local" : field in NUMBER_FIELDS ? "number" : "text";
    return (
      <input
        {...common}
        {...NUMBER_FIELDS[field]}
        type={type}
        onChange={(e) => onChange(e.target.value)}
        placeholder={`Enter ${label.toLowerCase()}`}
      />
    );
  };

  return (
    <div className={`mb-4 ${TEXTAREA_FIELDS.has(field) ? "md:col-span-2" : ""}`}>
      <label htmlFor={id} className="block text-sm font-medium text-gray-700 mb-1">
        {label}
        {required && <span className="text-red-500"> *</span>}
      </label>
      {renderInput()}
    </div>
  );
};

interface EditStationModalProps {
  isOpen: boolean;
  onClose: () => void;
  stationCode: string;
  stationData: StationValues;
  onSuccess: (updatedData: StationValues) => void;
  fieldsToEdit: readonly string[];
  title: string;
}

/** The form. Mounted when the popup opens, so it starts from the stored values each time. */
const EditStationForm = ({
  onClose,
  stationCode,
  stationData,
  onSuccess,
  fieldsToEdit,
  title,
}: Omit<EditStationModalProps, "isOpen">) => {
  const [initialValues] = useState(() => toFormValues(stationData, fieldsToEdit));
  const [values, setValues] = useState(initialValues);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lists, setLists] = useState<ReferenceLists>({ provinces: [], upts: [], networks: [] });

  const needsLists = fieldsToEdit.some((field) => field in REFERENCE_FIELDS);

  useEffect(() => {
    if (!needsLists) return;
    axiosInstance
      .get("/api/stasiun/foreign-key-options")
      .then((response) => {
        if (response.data.success) setLists(response.data.data);
      })
      .catch((err) => {
        console.error("Error fetching reference data:", err);
        setError("Failed to load the lists of provinces, network types and UPT.");
      });
  }, [needsLists]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const changes = changedValues(initialValues, values);
    if (Object.keys(changes).length === 0) {
      onClose();
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const response = await axiosInstance.put(`/api/stasiun/${stationCode}`, changes);
      if (response.data.success) {
        onSuccess(response.data.data);
        onClose();
      } else {
        setError(response.data.message || "Failed to update station data");
      }
    } catch (err: unknown) {
      console.error("Error updating station:", err);
      const response = (err as { response?: { data?: { message?: string } } }).response;
      setError(response?.data?.message || "Failed to update station data");
    } finally {
      setLoading(false);
    }
  };

  const optionsFor = (field: string) =>
    field in REFERENCE_FIELDS ? lists[REFERENCE_FIELDS[field as keyof typeof REFERENCE_FIELDS].list] : [];

  return (
    // Above the Leaflet map, whose controls use z-index 1000.
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-1100">
      <div className="bg-white rounded-lg shadow-xl max-w-2xl w-full mx-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-6 border-b border-gray-200">
          <h2 className="text-xl font-semibold text-gray-900">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="text-gray-400 hover:text-gray-600 transition-colors"
          >
            <X size={24} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6">
          {error && (
            <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-md">
              <p className="text-red-800 text-sm">{error}</p>
            </div>
          )}

          <p className="mb-4 text-sm text-gray-500">
            Station Code <span className="font-semibold text-gray-800">{stationCode}</span> (cannot be changed)
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4">
            {fieldsToEdit.map((field) => (
              <FormField
                key={field}
                field={field}
                value={values[field]}
                initialValue={initialValues[field]}
                options={optionsFor(field)}
                onChange={(value) => setValues((previous) => ({ ...previous, [field]: value }))}
              />
            ))}
          </div>

          <div className="flex justify-end gap-3 mt-2 pt-4 border-t border-gray-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-md transition-colors"
              disabled={loading}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 bg-blue-600 text-white hover:bg-blue-700 rounded-md transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              disabled={loading}
            >
              {loading ? "Updating..." : "Update"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

const EditStationModal = ({ isOpen, ...form }: EditStationModalProps) =>
  isOpen ? <EditStationForm {...form} /> : null;

export default EditStationModal;
