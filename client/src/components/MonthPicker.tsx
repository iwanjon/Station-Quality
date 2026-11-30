import { forwardRef, type ButtonHTMLAttributes } from "react";
import DatePicker from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";
import { Calendar } from "lucide-react";
import { MONTH_NAMES } from "../utilities/availability";

export interface YearMonth {
  year: number;
  /** 0 = January */
  month: number;
}

const toDate = ({ year, month }: YearMonth) => new Date(year, month, 1);

/** Looks like a form field but cannot be typed into, so no invalid date can be entered. */
const MonthButton = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { text?: string }>(
  ({ text, ...props }, ref) => (
    <button
      {...props}
      ref={ref}
      type="button"
      className="flex items-center justify-between gap-2 border border-gray-300 bg-white px-2 py-1.5 rounded text-xs w-full cursor-pointer focus:outline-none focus:ring-1 focus:ring-blue-500"
    >
      <span>{text}</span>
      <Calendar size={14} className="text-gray-500" />
    </button>
  )
);

interface MonthPickerProps {
  id: string;
  value: YearMonth;
  onChange: (value: YearMonth) => void;
  /** First and last selectable month, both included. */
  min?: YearMonth;
  max?: YearMonth;
}

/**
 * Month and year selector. Used instead of <input type="month">, which Firefox and Safari show as
 * a plain text box.
 */
const MonthPicker = ({ id, value, onChange, min, max }: MonthPickerProps) => (
  <DatePicker
    id={id}
    selected={toDate(value)}
    onChange={(date: Date | null) => {
      if (date) onChange({ year: date.getFullYear(), month: date.getMonth() });
    }}
    minDate={min && toDate(min)}
    maxDate={max && toDate(max)}
    showMonthYearPicker
    renderMonthContent={(month) => MONTH_NAMES[month].slice(0, 3)}
    customInput={<MonthButton text={`${MONTH_NAMES[value.month]} ${value.year}`} />}
    wrapperClassName="w-full"
    popperClassName="!z-50"
  />
);

export default MonthPicker;
