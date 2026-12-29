import { useRef, useState } from "react";
import {
  RETENTION_DAYS,
  RETENTION_MONTHS,
  addDays,
  daysUntilExpiry,
  fileStatusLabel,
  formatFileSize,
  type StoredFile,
} from "./retention";
import { dateLabel } from "./hospital-demo";
import type { Role } from "./demo-auth";
import { Dialog, Icon } from "./ui";

const categories: StoredFile["category"][] = [
  "Lab report",
  "Scan / Imaging",
  "Prescription",
  "Consent form",
  "Invoice",
  "Other",
];

export default function FilesPanel({
  files,
  deletedCount,
  role,
  onUpload,
  onDelete,
  onRunCleanup,
}: {
  files: (StoredFile & { hasContent?: boolean })[];
  deletedCount: number;
  role: Role;
  onUpload: (file: StoredFile, contentBase64?: string, mimeType?: string) => void;
  onDelete: (id: string) => void;
  onRunCleanup: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [category, setCategory] = useState<StoredFile["category"]>("Lab report");
  const [query, setQuery] = useState("");
  const [viewing, setViewing] = useState<(StoredFile & { hasContent?: boolean }) | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<StoredFile | null>(null);

  function downloadMetadataCopy(file: StoredFile) {
    const text = [
      "CAREPOINT DOCUMENT RECORD",
      "-------------------------",
      `Document ID:     ${file.id}`,
      `File Name:       ${file.name}`,
      `Category:        ${file.category}`,
      `File Size:       ${file.sizeLabel}`,
      `Uploaded By:     ${file.uploadedBy}`,
      `Uploaded On:     ${file.uploadedAt}`,
      `Auto-deletes On: ${file.expiresAt} (${daysUntilExpiry(file)} days left)`,
      `Status:          ${fileStatusLabel(file)}`,
    ].join("\n");
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${file.id}-${file.name.replace(/\.[^.]+$/, "")}.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const visible = files.filter((f) =>
    `${f.id} ${f.name} ${f.category} ${f.uploadedBy}`.toLowerCase().includes(query.toLowerCase()),
  );

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0];
    if (!picked) return;
    const today = new Date().toISOString().slice(0, 10);
    const meta: StoredFile = {
      id: `DOC-${String(Math.floor(1000 + Math.random() * 9000))}`,
      name: picked.name,
      category,
      sizeLabel: formatFileSize(picked.size),
      uploadedAt: today,
      expiresAt: addDays(today, RETENTION_DAYS),
      uploadedBy: role,
    };
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const base64 = result.includes(",") ? result.split(",")[1] : undefined;
      onUpload(meta, base64, picked.type || "application/octet-stream");
    };
    reader.onerror = () => onUpload(meta);
    reader.readAsDataURL(picked);
    e.target.value = "";
  }

  return (
    <div className="grid gap-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-[#c9d8c8] bg-primary-soft p-4">
        <div className="grid gap-1">
          <p className="flex items-center gap-2 text-sm font-semibold text-primary">
            <Icon name="clock" size={16} />
            Auto-deletion policy: {RETENTION_MONTHS} months ({RETENTION_DAYS} days)
          </p>
          <p className="text-sm text-muted">
            Files are automatically removed {RETENTION_DAYS} days after upload.{" "}
            {deletedCount > 0
              ? `${deletedCount} expired ${deletedCount === 1 ? "file was" : "files were"} automatically deleted this session.`
              : "No expired files are currently waiting for removal."}
          </p>
        </div>
        <button
          type="button"
          className="btn !min-h-11 shrink-0"
          onClick={onRunCleanup}
        >
          Check expired files
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
        <div className="flex flex-wrap items-center gap-2">
          <input
            className="mini !min-h-11 max-w-52"
            type="search"
            aria-label="Search files"
            placeholder="Search files…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <select
            className="mini !min-h-11"
            aria-label="Category for uploaded file"
            value={category}
            onChange={(e) => setCategory(e.target.value as StoredFile["category"])}
          >
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div>
          <input
            ref={inputRef}
            type="file"
            onChange={handleFileChange}
            className="hidden"
            aria-label="Upload file"
          />
          <button
            type="button"
            className="btn action !min-h-11"
            onClick={() => inputRef.current?.click()}
          >
            <Icon name="plus" size={16} />
            Upload file
          </button>
        </div>
      </div>

      {visible.length === 0 ? (
        <div className="grid justify-items-center gap-2 py-10 text-center text-muted">
          <Icon name="file" size={28} />
          <p className="font-semibold text-ink">No active files</p>
          <p className="text-sm">Upload a file or clear your search filter.</p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-canvas text-xs text-muted">
              <tr>
                <th className="p-3 font-medium">File</th>
                <th className="p-3 font-medium">Category</th>
                <th className="p-3 font-medium">Uploaded</th>
                <th className="p-3 font-medium">Auto-deletes on</th>
                <th className="p-3 font-medium">Status</th>
                <th className="p-3 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {visible.map((file) => {
                const status = fileStatusLabel(file);
                const left = daysUntilExpiry(file);
                const expiring = status === "Expiring soon";
                return (
                  <tr key={file.id} className="hover:bg-primary-soft/45">
                    <td className="p-3">
                      <button
                        type="button"
                        onClick={() => setViewing(file)}
                        className="text-left font-semibold text-primary hover:underline"
                      >
                        {file.name}
                      </button>
                      <p className="text-xs text-muted">
                        {file.id} · {file.sizeLabel} · {file.uploadedBy}
                      </p>
                    </td>
                    <td className="p-3 text-muted">{file.category}</td>
                    <td className="p-3 text-muted">{dateLabel(file.uploadedAt)}</td>
                    <td className="p-3">
                      <span className="font-medium text-ink">{dateLabel(file.expiresAt)}</span>
                      <span className="block text-xs text-muted">
                        {left} {left === 1 ? "day" : "days"} left
                      </span>
                    </td>
                    <td className="p-3">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
                          expiring
                            ? "bg-[#f9efe3] text-[#a45d19]"
                            : "bg-primary-soft text-[#2f7651]"
                        }`}
                      >
                        <Icon name={expiring ? "clock" : "shield"} size={13} />
                        {status}
                      </span>
                    </td>
                    <td className="p-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          className="mini !min-h-11 text-primary hover:bg-primary-soft"
                          onClick={() => setViewing(file)}
                        >
                          View
                        </button>
                        {file.hasContent ? (
                          <a
                            href={`/api/files/${encodeURIComponent(file.id)}/download`}
                            className="mini !min-h-11 text-primary hover:bg-primary-soft"
                          >
                            Download
                          </a>
                        ) : (
                          <button
                            type="button"
                            className="mini !min-h-11 text-primary hover:bg-primary-soft"
                            onClick={() => downloadMetadataCopy(file)}
                          >
                            Download
                          </button>
                        )}
                        <button
                          type="button"
                          className="mini !min-h-11 text-[#b33d37] hover:bg-[#faeae9] hover:text-[#b33d37]"
                          onClick={() => setConfirmDelete(file)}
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {viewing && (
        <Dialog title={viewing.name} onClose={() => setViewing(null)}>
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-muted">Document ID</dt>
              <dd className="font-semibold text-ink">{viewing.id}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Category</dt>
              <dd className="font-semibold text-ink">{viewing.category}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Uploaded by</dt>
              <dd className="font-semibold text-ink">{viewing.uploadedBy}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">File size</dt>
              <dd className="font-semibold text-ink">{viewing.sizeLabel}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Uploaded on</dt>
              <dd className="font-semibold text-ink">{dateLabel(viewing.uploadedAt)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Auto-deletes on</dt>
              <dd className="font-semibold text-ink">
                {dateLabel(viewing.expiresAt)} ({daysUntilExpiry(viewing)} days left)
              </dd>
            </div>
          </dl>

          {!viewing.hasContent && (
            <p className="mt-4 rounded-lg bg-canvas px-3 py-2.5 text-xs text-muted">
              Sample record created without an attached PDF binary. Upload a real file via{" "}
              <strong className="text-ink">+ Upload file</strong> to store and download the exact
              document from Neon Postgres.
            </p>
          )}

          <div className="mt-6 flex flex-wrap justify-end gap-2">
            <button type="button" className="btn !min-h-11" onClick={() => setViewing(null)}>
              Close
            </button>
            {viewing.hasContent ? (
              <a
                href={`/api/files/${encodeURIComponent(viewing.id)}/download`}
                className="btn action !min-h-11"
              >
                Download file
              </a>
            ) : (
              <button
                type="button"
                className="btn action !min-h-11"
                onClick={() => downloadMetadataCopy(viewing)}
              >
                Download record copy
              </button>
            )}
          </div>
        </Dialog>
      )}

      {confirmDelete && (
        <Dialog title="Delete file now?" onClose={() => setConfirmDelete(null)}>
          <p className="text-sm leading-6 text-muted">
            Remove <strong className="text-ink">{confirmDelete.name}</strong> before its scheduled
            auto-deletion date ({dateLabel(confirmDelete.expiresAt)})? This only affects the current
            demo session.
          </p>
          <div className="mt-6 flex justify-end gap-2">
            <button
              type="button"
              className="btn !min-h-11"
              onClick={() => setConfirmDelete(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn !min-h-11 border-[#b33d37] bg-[#b33d37] text-white hover:bg-[#96312c]"
              onClick={() => {
                onDelete(confirmDelete.id);
                setConfirmDelete(null);
              }}
            >
              Delete file
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
