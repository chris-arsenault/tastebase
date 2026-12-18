import { useEffect, type SubmitEvent } from "react";
import { useCamera, type CameraControls } from "../hooks/useCamera";
import { useRecorder, type RecorderControls } from "../hooks/useRecorder";
import type { FormState } from "../hooks/useTastings";
import type { ProductType, TastingRecord } from "../types";
import {
  MediaSlot,
  VoiceCapture,
  DetailsSection,
  RatingsSection,
  NotesSection,
  FormFooter,
} from "./TastingFormSections";

function useTastingMedia(
  onError: (msg: string) => void,
  formMode: "add" | "edit",
  viewingRecord: TastingRecord | null,
) {
  const productCamera = useCamera(onError);
  const ingredientsCamera = useCamera(onError);
  const nutritionCamera = useCamera(onError);
  const recorder = useRecorder(onError);
  const setProductPreview = productCamera.setExistingPreview;
  const setIngredientsPreview = ingredientsCamera.setExistingPreview;
  const setNutritionPreview = nutritionCamera.setExistingPreview;

  useEffect(() => {
    if (formMode !== "edit" || !viewingRecord) return;
    setProductPreview(viewingRecord.imageUrl ?? "");
    setIngredientsPreview(viewingRecord.ingredientsImageUrl ?? "");
    setNutritionPreview(viewingRecord.nutritionImageUrl ?? "");
  }, [
    formMode,
    viewingRecord,
    setProductPreview,
    setIngredientsPreview,
    setNutritionPreview,
  ]);

  const collectMediaData = () => ({
    imageBase64: productCamera.base64,
    imageMimeType: productCamera.mimeType,
    ingredientsImageBase64: ingredientsCamera.base64,
    ingredientsImageMimeType: ingredientsCamera.mimeType,
    nutritionImageBase64: nutritionCamera.base64,
    nutritionImageMimeType: nutritionCamera.mimeType,
    audioBlob: recorder.audioBlob,
    audioMimeType: recorder.audioMimeType,
  });

  const cameras = [productCamera, ingredientsCamera, nutritionCamera];
  const hasMedia =
    cameras.some((c) => Boolean(c.base64)) || Boolean(recorder.audioBlob);
  const isProcessingMedia = cameras.some((c) => c.processing);

  return {
    productCamera,
    ingredientsCamera,
    nutritionCamera,
    recorder,
    collectMediaData,
    hasMedia,
    isProcessingMedia,
  };
}

type ToggleState = {
  value: boolean;
  set: (v: boolean) => void;
};

function FormFieldSections({
  form,
  setForm,
  formProductType,
}: Readonly<{
  form: FormState;
  setForm: React.Dispatch<React.SetStateAction<FormState>>;
  formProductType: string;
}>) {
  return (
    <>
      <DetailsSection form={form} setForm={setForm} />
      <RatingsSection
        form={form}
        setForm={setForm}
        formProductType={formProductType}
      />
      <NotesSection form={form} setForm={setForm} />
    </>
  );
}

function MediaSection({
  formMode,
  mediaExpanded,
  productCamera,
  ingredientsCamera,
  nutritionCamera,
  recorder,
}: Readonly<{
  formMode: "add" | "edit";
  mediaExpanded: ToggleState;
  productCamera: CameraControls;
  ingredientsCamera: CameraControls;
  nutritionCamera: CameraControls;
  recorder: RecorderControls;
}>) {
  return (
    <section className="form-section">
      <div className="form-section-header">
        <h3>{"\uD83D\uDCF7"} Photos</h3>
        {formMode === "edit" && (
          <button
            type="button"
            className="form-section-toggle"
            onClick={() => mediaExpanded.set(!mediaExpanded.value)}
          >
            {mediaExpanded.value ? "Hide" : "Edit"}
          </button>
        )}
      </div>
      {(formMode === "add" || mediaExpanded.value) && (
        <div className="media-grid">
          <MediaSlot
            label="Product"
            icon={"\uD83D\uDCF7"}
            camera={productCamera}
          />
          <MediaSlot
            label="Ingredients"
            icon={"\uD83D\uDCCB"}
            camera={ingredientsCamera}
            small
          />
          <MediaSlot
            label="Nutrition"
            icon={"\uD83D\uDCCA"}
            camera={nutritionCamera}
            small
          />
        </div>
      )}
      {formMode === "add" && <VoiceCapture recorder={recorder} />}
    </section>
  );
}

function FormHeader({
  formMode,
  onClose,
}: Readonly<{ formMode: "add" | "edit"; onClose: () => void }>) {
  return (
    <header className="form-header">
      <h2>{formMode === "edit" ? "Edit Tasting" : "New Tasting"}</h2>
      <button
        type="button"
        className="form-close btn-icon"
        onClick={onClose}
        aria-label="Close"
      >
        {"×"}
      </button>
    </header>
  );
}

const resolveProductType = (
  record: TastingRecord | null,
  formMode: string,
  productType: ProductType | "all",
) => record?.productType ?? (formMode === "add" ? productType : "sauce");

type TastingFormProps = {
  formMode: "add" | "edit";
  form: FormState;
  setForm: React.Dispatch<React.SetStateAction<FormState>>;
  manualFields: ToggleState;
  mediaExpanded: ToggleState;
  submitStatus: "idle" | "saving" | "saved";
  viewingRecord: TastingRecord | null;
  productType: ProductType | "all";
  errorMessage: string;
  onSubmit: (mediaData: {
    imageBase64: string;
    imageMimeType: string;
    ingredientsImageBase64: string;
    ingredientsImageMimeType: string;
    nutritionImageBase64: string;
    nutritionImageMimeType: string;
    audioBlob: Blob | null;
    audioMimeType: string;
  }) => void;
  onClose: () => void;
  onError: (msg: string) => void;
};

export function TastingForm({
  formMode,
  form,
  setForm,
  manualFields,
  mediaExpanded,
  submitStatus,
  viewingRecord,
  productType,
  errorMessage,
  onSubmit,
  onClose,
  onError,
}: Readonly<TastingFormProps>) {
  const media = useTastingMedia(onError, formMode, viewingRecord);
  const showFields = formMode === "edit" || manualFields.value;
  const formProductType = resolveProductType(
    viewingRecord,
    formMode,
    productType,
  );
  const canSubmit =
    submitStatus !== "saving" &&
    !media.isProcessingMedia &&
    (showFields || media.hasMedia);

  const handleFormSubmit = (event: SubmitEvent) => {
    event.preventDefault();
    onSubmit(media.collectMediaData());
  };

  return (
    <div className="form-overlay">
      <section className="form-modal" role="dialog" aria-modal="true">
        <FormHeader formMode={formMode} onClose={onClose} />
        <form className="form-body" onSubmit={handleFormSubmit}>
          {errorMessage && <div className="error-banner">{errorMessage}</div>}
          <MediaSection
            formMode={formMode}
            mediaExpanded={mediaExpanded}
            productCamera={media.productCamera}
            ingredientsCamera={media.ingredientsCamera}
            nutritionCamera={media.nutritionCamera}
            recorder={media.recorder}
          />
          {showFields && (
            <FormFieldSections
              form={form}
              setForm={setForm}
              formProductType={formProductType}
            />
          )}
          {!showFields && (
            <button
              type="button"
              className="form-toggle-manual"
              onClick={() => manualFields.set(true)}
            >
              + Add details manually
            </button>
          )}
          <FormFooter
            submitStatus={submitStatus}
            canSubmit={canSubmit}
            onClose={onClose}
          />
        </form>
      </section>
    </div>
  );
}
