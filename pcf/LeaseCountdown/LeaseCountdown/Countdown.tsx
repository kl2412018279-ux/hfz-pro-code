import * as React from "react";

export interface ICountdownProps {
  endDate: Date | null;
  disabled: boolean;
  onChange: (value: Date | null) => void;
}

interface IStatus {
  label: string;
  color: string;
  background: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function twoDigits(n: number): string {
  return ("0" + n).slice(-2);
}

function toInputValue(d: Date | null): string {
  if (!d) {
    return "";
  }
  return d.getFullYear() + "-" + twoDigits(d.getMonth() + 1) + "-" + twoDigits(d.getDate());
}

export function getStatus(endDate: Date | null, today: Date = new Date()): IStatus {
  if (!endDate) {
    return { label: "No end date", color: "#605E5C", background: "#F3F2F1" };
  }
  const days = Math.round((startOfDay(endDate).getTime() - startOfDay(today).getTime()) / DAY_MS);

  if (days < 0) {
    const ago = -days;
    return { label: "Expired " + ago + (ago === 1 ? " day" : " days") + " ago", color: "#FFFFFF", background: "#323130" };
  }
  if (days === 0) {
    return { label: "Ends today", color: "#FFFFFF", background: "#A4262C" };
  }
  if (days < 30) {
    return { label: days + (days === 1 ? " day" : " days") + " left", color: "#FFFFFF", background: "#A4262C" };
  }
  if (days <= 90) {
    return { label: days + " days left", color: "#323130", background: "#FFC83D" };
  }
  return { label: days + " days left", color: "#FFFFFF", background: "#107C10" };
}

export const Countdown: React.FC<ICountdownProps> = (props) => {
  const status = getStatus(props.endDate);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>): void => {
    const value = e.target.value; // format: yyyy-mm-dd
    if (!value) {
      props.onChange(null);
      return;
    }
    const parts = value.split("-");
    props.onChange(new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])));
  };

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
      <input
        type="date"
        aria-label="Lease end date"
        value={toInputValue(props.endDate)}
        disabled={props.disabled}
        onChange={handleChange}
        style={{ height: 32, padding: "0 8px", border: "1px solid #8A8886", borderRadius: 4, fontFamily: "inherit" }}
      />
      <span
        style={{ padding: "4px 10px", borderRadius: 12, background: status.background, color: status.color, fontWeight: 600, fontSize: 12 }}
      >
        {status.label}
      </span>
    </div>
  );
};