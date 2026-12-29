import { useState, type FormEvent } from "react";
import Booking from "./Booking";
import Invoice from "./Invoice";
import { demoPassword, type Role } from "./demo-auth";
import {
  type Action,
  type Entry,
  type RecordData,
  type Store,
  money,
  due,
  applyAction,
} from "./hospital-demo";
import { fieldsFor, actions } from "./hospital-forms";
import { Dialog } from "./ui";
const primary = "btn action",
  secondary = "btn",
  inputClass = "";
export default function WorkflowForm({
  action,
  row,
  db,
  role,
  onClose,
  onSave,
}: {
  action: Action;
  row?: Entry;
  db: Store;
  role: Role;
  onClose: () => void;
  onSave: (db: Store) => void;
}) {
  const [error, setError] = useState("");
  const [step, changeStep] = useState(0);
  const registration = action === "patient" || action === "editPatient";
  const [prescribing, setPrescribing] = useState(false);
  const fields = fieldsFor(action, db, role, row).filter(
    (field) => action !== "consultation" || field.key !== "quantity" || prescribing,
  );
  const noOptions = fields.find((f) => f.options && !f.optional && f.options.length === 0);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (registration && step === 0) {
      changeStep(1);
      event.currentTarget.closest("dialog")?.scrollTo(0, 0);
      return;
    }
    const values = Object.fromEntries(new FormData(event.currentTarget).entries()) as RecordData;
    const result = applyAction(db, role, action, values, row?.id);
    if (!result.ok) return setError(result.error);
    onSave(result.store);
  }
  const title =
    action === "userStatus" && row
      ? row.data.status === "Active"
        ? "Lock account"
        : "Unlock account"
      : actions[action];
  return (
    <Dialog title={title} onClose={onClose}>
      {row && (
        <p className="mb-4 text-sm text-muted">
          {row.name} · {row.id}
          {action === "payment" ? ` · ${money(due(row))} due` : ""}
        </p>
      )}
      {action === "user" && (
        <p className="mb-4 text-sm text-muted">
          New staff can sign in with their demo email and the shared demo password:{" "}
          <strong>{demoPassword}</strong>
        </p>
      )}
      {!fields.length && action !== "reschedule" && (
        <p className="mb-5 text-sm leading-6 text-muted">
          Confirm this change to the sample record. It only affects this demo session.
        </p>
      )}
      <form
        onSubmit={submit}
        onChange={(e) => {
          setError("");
          const input = e.target;
          if (input instanceof HTMLSelectElement && input.name === "stock")
            setPrescribing(!!input.value);
        }}
        className="workflow grid grid-cols-1 gap-4"
      >
        {(action === "appointment" || action === "reschedule") && (
          <Booking db={db} visit={row} portal={role === "Patient"} />
        )}
        {registration && (
          <p className="rounded-lg bg-primary-soft p-3 font-medium text-primary">
            {step === 0 ? "1 of 2 · Patient details" : "2 of 2 · Contacts & medical history"}
          </p>
        )}
        {fields.map(
          ({ key, label, type, options, optional, initial, min, max, step: increment }, index) => (
            <label
              key={key}
              style={
                registration && (step === 0 ? index >= 5 : index < 5)
                  ? { display: "none" }
                  : undefined
              }
              className="grid gap-1.5 text-sm font-semibold"
            >
              <span>
                {label}
                {optional && <span className="font-normal text-muted"> (optional)</span>}
              </span>
              {type === "select" ? (
                <select
                  className={inputClass}
                  name={key}
                  required={!optional}
                  defaultValue={initial ?? ""}
                >
                  <option value="">
                    {options?.length ? "Select an option" : "No options available"}
                  </option>
                  {options?.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              ) : type === "textarea" ? (
                <textarea
                  name={key}
                  required={!optional}
                  maxLength={2000}
                  rows={3}
                  className={inputClass}
                  defaultValue={initial}
                />
              ) : (
                <input
                  name={key}
                  type={type}
                  required={!optional}
                  min={min}
                  max={max}
                  step={increment}
                  maxLength={180}
                  className={inputClass}
                  defaultValue={initial}
                />
              )}
            </label>
          ),
        )}
        {action === "bill" && <Invoice />}
        {registration && step === 1 && (
          <button className="link" type="button" onClick={() => changeStep(0)}>
            Back to patient details
          </button>
        )}
        {noOptions && (
          <p role="status" className="rounded-lg bg-[#fbf1e2] p-3 text-sm text-[#7a4b10]">
            {noOptions.key === "bed"
              ? "No free beds. Discharge a patient before assigning a bed."
              : "All registered patients are already admitted."}
          </p>
        )}
        {error && (
          <p role="alert" className="rounded-lg bg-[#fbeae6] p-3 text-sm text-[#8f2d14]">
            {error}
          </p>
        )}
        <div className="sticky -bottom-5 flex flex-wrap justify-end gap-2 border-t border-line bg-white py-3 sm:-bottom-7">
          <button type="button" className={secondary} onClick={onClose}>
            {fields.length ? "Cancel" : "Go back"}
          </button>
          <button type="submit" disabled={!!noOptions} className={`${primary} !w-auto`}>
            {registration && step === 0 ? "Continue" : title}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
