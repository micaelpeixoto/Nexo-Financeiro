import {
  previewUserId, validatePreviewInput, type StoredInstallmentPreview, type InstallmentPreviewStore,
} from '../application/installment-preview.ts';

/** Ephemeral test adapter for one installment preview per fictitious context. */
export function inMemoryInstallmentPreviews(): InstallmentPreviewStore {
  const previews = new Map<string, StoredInstallmentPreview>();

  return {
    save(context, input) {
      const ownerId = previewUserId(context);
      previews.set(ownerId, {ownerId, input: validatePreviewInput(input)});
    },
    find(context) {
      const stored = previews.get(previewUserId(context));
      return stored === undefined ? undefined : {...stored, input: {...stored.input}};
    },
  };
}
