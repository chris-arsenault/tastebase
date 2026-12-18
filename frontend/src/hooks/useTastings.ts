import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  createTasting,
  deleteTasting as apiDeleteTasting,
  fetchTastings,
  rerunTasting,
  updateTastingMedia,
} from "../api";
import type { AuthState } from "./useAuth";
import type { TastingRecord } from "../types";
import {
  buildCreatePayload,
  buildEditMediaPayload,
  toNumberOrNull,
  uploadAllMedia,
  type MediaData,
} from "./useTastings.media";

type FormMode = "add" | "edit";

const emptyForm = {
  name: "",
  maker: "",
  date: "",
  score: "",
  style: "",
  heatUser: "",
  heatVendor: "",
  tastingNotesUser: "",
  tastingNotesVendor: "",
  productUrl: "",
};

export type FormState = typeof emptyForm;

const PROCESSING_REFRESH_MS = 8000;
const TERMINAL_STATUSES = new Set(["complete", "error"]);

const numToString = (value: number | null | undefined) =>
  value != null ? String(value) : "";

const recordToFormState = (record: TastingRecord): FormState => ({
  name: record.name || "",
  maker: record.maker || "",
  date: record.date || "",
  score: numToString(record.score),
  style: record.style || "",
  heatUser: numToString(record.heatUser),
  heatVendor: numToString(record.heatVendor),
  tastingNotesUser: record.tastingNotesUser || "",
  tastingNotesVendor: record.tastingNotesVendor || "",
  productUrl: record.productUrl || "",
});

const trimFallback = (value: string, fallback: string) =>
  value.trim() || fallback;
const numFallback = (value: string, fallback: number | null) =>
  toNumberOrNull(value) ?? fallback;

const performEdit = async (
  id: string,
  formData: FormState,
  mediaData: MediaData,
  token: string,
  ops: TastingOps,
) => {
  const keys = await uploadAllMedia(mediaData, token);
  const mediaPayload = buildEditMediaPayload(keys);
  const updatedMedia = mediaPayload
    ? await updateTastingMedia(id, mediaPayload, token)
    : null;
  ops.update(id, (t) => buildEditedRecord(t, updatedMedia ?? t, formData));
};

const performCreate = async (
  formData: FormState,
  mediaData: MediaData,
  token: string,
  ops: TastingOps,
) => {
  const keys = await uploadAllMedia(mediaData, token);
  await createTasting(buildCreatePayload(formData, keys), token);
  ops.reload(true);
};

const buildEditedRecord = (
  existing: TastingRecord,
  base: TastingRecord,
  formData: FormState,
): TastingRecord => ({
  ...base,
  name: trimFallback(formData.name, existing.name),
  maker: trimFallback(formData.maker, existing.maker),
  date: formData.date || existing.date,
  score: numFallback(formData.score, existing.score),
  style: trimFallback(formData.style, existing.style),
  heatUser: numFallback(formData.heatUser, existing.heatUser),
  heatVendor: numFallback(formData.heatVendor, existing.heatVendor),
  tastingNotesUser: trimFallback(
    formData.tastingNotesUser,
    existing.tastingNotesUser,
  ),
  tastingNotesVendor: trimFallback(
    formData.tastingNotesVendor,
    existing.tastingNotesVendor,
  ),
  productUrl: trimFallback(formData.productUrl, existing.productUrl),
  needsAttention: false,
  attentionReason: undefined,
});

const asError = (error: unknown) => (error as Error).message;

const isProcessingTasting = (item: TastingRecord) =>
  Boolean(item.status && !TERMINAL_STATUSES.has(item.status));

function useFormState(clearError: () => void) {
  const [formOpen, setFormOpen] = useState(false);
  const [formMode, setFormMode] = useState<FormMode>("add");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [viewingRecord, setViewingRecord] = useState<TastingRecord | null>(
    null,
  );
  const [form, setForm] = useState({ ...emptyForm });
  const [showManualFields, setShowManualFields] = useState(false);
  const [mediaExpanded, setMediaExpanded] = useState(true);
  const [viewOpen, setViewOpen] = useState(false);

  const openAddForm = () => {
    clearError();
    setFormMode("add");
    setEditingId(null);
    setForm({ ...emptyForm });
    setShowManualFields(false);
    setMediaExpanded(true);
    setViewOpen(false);
    setViewingRecord(null);
    setFormOpen(true);
  };

  const openEditForm = (record: TastingRecord) => {
    clearError();
    setFormMode("edit");
    setEditingId(record.id);
    setViewingRecord(record);
    setMediaExpanded(false);
    setViewOpen(false);
    setForm(recordToFormState(record));
    setShowManualFields(true);
    setFormOpen(true);
  };

  const closeForm = () => {
    clearError();
    setFormOpen(false);
    setFormMode("add");
    setEditingId(null);
    setViewingRecord(null);
    setShowManualFields(false);
    setMediaExpanded(true);
  };

  const openViewModal = (record: TastingRecord) => {
    setViewingRecord(record);
    setViewOpen(true);
  };

  const closeViewModal = () => {
    setViewOpen(false);
    setViewingRecord(null);
  };

  return {
    formOpen,
    formMode,
    editingId,
    viewingRecord,
    form,
    setForm,
    showManualFields,
    setShowManualFields,
    mediaExpanded,
    setMediaExpanded,
    viewOpen,
    openAddForm,
    openEditForm,
    closeForm,
    openViewModal,
    closeViewModal,
  };
}

function useInitialFetch() {
  const [tastings, setTastings] = useState<TastingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const requestIdRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(
    () => () => {
      mountedRef.current = false;
      requestIdRef.current += 1;
    },
    [],
  );

  const reload = useCallback((showLoading = false, forceFresh = false) => {
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    if (showLoading) setLoading(true);
    setRefreshing(true);
    fetchTastings({ forceFresh })
      .then((data) => {
        if (mountedRef.current && requestId === requestIdRef.current) {
          setTastings(data);
        }
      })
      .catch((e: unknown) => {
        if (mountedRef.current && requestId === requestIdRef.current) {
          setErrorMessage(asError(e));
        }
      })
      .finally(() => {
        if (mountedRef.current && requestId === requestIdRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      });
  }, []);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => reload(true), 0);
    return () => window.clearTimeout(timeoutId);
  }, [reload]);

  return {
    tastings,
    setTastings,
    loading,
    refreshing,
    errorMessage,
    setErrorMessage,
    reload,
  };
}

type TastingOps = {
  update: (id: string, updater: (t: TastingRecord) => TastingRecord) => void;
  remove: (id: string) => void;
  reload: (showLoading?: boolean, forceFresh?: boolean) => void;
  setError: (msg: string) => void;
};

function useTastingOps(
  setTastings: React.Dispatch<React.SetStateAction<TastingRecord[]>>,
  setErrorMessage: (msg: string) => void,
  reload: TastingOps["reload"],
): TastingOps {
  return {
    update: (id, updater) =>
      setTastings((prev) => prev.map((t) => (t.id === id ? updater(t) : t))),
    remove: (id) => setTastings((prev) => prev.filter((t) => t.id !== id)),
    reload,
    setError: setErrorMessage,
  };
}

function useProcessingRefresh(
  hasProcessingTastings: boolean,
  reload: TastingOps["reload"],
) {
  useEffect(() => {
    if (!hasProcessingTastings) return undefined;
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") reload(false, true);
    }, PROCESSING_REFRESH_MS);
    return () => window.clearInterval(intervalId);
  }, [hasProcessingTastings, reload]);

  useEffect(() => {
    if (!hasProcessingTastings) return undefined;
    const refreshOnVisible = () => {
      if (document.visibilityState === "visible") reload(false, true);
    };
    document.addEventListener("visibilitychange", refreshOnVisible);
    window.addEventListener("focus", refreshOnVisible);
    return () => {
      document.removeEventListener("visibilitychange", refreshOnVisible);
      window.removeEventListener("focus", refreshOnVisible);
    };
  }, [hasProcessingTastings, reload]);
}

function useSubmission(
  auth: AuthState,
  formState: ReturnType<typeof useFormState>,
  ops: TastingOps,
) {
  const [submitStatus, setSubmitStatus] = useState<"idle" | "saving" | "saved">(
    "idle",
  );
  const [rerunId, setRerunId] = useState<string | null>(null);

  const finishSubmit = () => {
    setSubmitStatus("saved");
    formState.closeForm();
  };

  const handleSubmit = (mediaData: MediaData) => {
    if (auth.status !== "signedIn") {
      ops.setError("Sign in to save.");
      return;
    }
    setSubmitStatus("saving");
    ops.setError("");
    const op =
      formState.formMode === "edit" && formState.editingId
        ? performEdit(
            formState.editingId,
            formState.form,
            mediaData,
            auth.token,
            ops,
          )
        : performCreate(formState.form, mediaData, auth.token, ops);
    op.then(finishSubmit)
      .catch((e: unknown) => ops.setError(asError(e)))
      .finally(() => setSubmitStatus("idle"));
  };

  const handleRerun = (record: TastingRecord) => {
    if (auth.status !== "signedIn") {
      ops.setError("Sign in to rerun.");
      return;
    }
    ops.setError("");
    setRerunId(record.id);
    rerunTasting(record.id, auth.token)
      .then(() => {
        ops.update(record.id, (item) => ({
          ...item,
          status: "pending",
          processingError: undefined,
        }));
        ops.reload(true);
      })
      .catch((e: unknown) => ops.setError(asError(e)))
      .finally(() => setRerunId(null));
  };

  return { submitStatus, rerunId, handleSubmit, handleRerun };
}

function useDeletion(auth: AuthState, ops: TastingOps) {
  const [deleteTarget, setDeleteTarget] = useState<TastingRecord | null>(null);
  const [deleteStatus, setDeleteStatus] = useState<"idle" | "deleting">("idle");

  const openDeleteModal = (record: TastingRecord) => {
    if (auth.status !== "signedIn") {
      ops.setError("Sign in to delete.");
      return;
    }
    setDeleteTarget(record);
  };

  const closeDeleteModal = () => {
    setDeleteTarget(null);
    setDeleteStatus("idle");
  };

  const confirmDelete = () => {
    if (!deleteTarget || auth.status !== "signedIn") return;
    ops.setError("");
    setDeleteStatus("deleting");
    apiDeleteTasting(deleteTarget.id, auth.token)
      .then(() => {
        ops.remove(deleteTarget.id);
        closeDeleteModal();
      })
      .catch((e: unknown) => {
        ops.setError(asError(e));
        setDeleteStatus("idle");
      });
  };

  return {
    deleteTarget,
    deleteStatus,
    openDeleteModal,
    closeDeleteModal,
    confirmDelete,
  };
}

export function useTastings(auth: AuthState) {
  const {
    tastings,
    setTastings,
    loading,
    refreshing,
    errorMessage,
    setErrorMessage,
    reload,
  } = useInitialFetch();
  const clearError = useCallback(() => setErrorMessage(""), [setErrorMessage]);
  const formState = useFormState(clearError);
  const ops = useTastingOps(setTastings, setErrorMessage, reload);
  const submission = useSubmission(auth, formState, ops);
  const deletion = useDeletion(auth, ops);
  const hasProcessingTastings = useMemo(
    () => tastings.some(isProcessingTasting),
    [tastings],
  );
  useProcessingRefresh(hasProcessingTastings, reload);
  const refresh = useCallback(() => reload(false, true), [reload]);

  useEffect(() => {
    if (auth.status === "signedOut") {
      formState.closeForm();
      formState.closeViewModal();
    }
  }, [auth.status]); // eslint-disable-line react-hooks/exhaustive-deps -- only react to auth changes

  return {
    tastings,
    loading,
    refreshing,
    errorMessage,
    setErrorMessage,
    refresh,
    hasProcessingTastings,
    ...formState,
    ...submission,
    ...deletion,
  };
}
