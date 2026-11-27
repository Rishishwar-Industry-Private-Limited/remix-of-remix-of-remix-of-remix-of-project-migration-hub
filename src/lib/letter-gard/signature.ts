import { letterRpc } from "./api";

export type SignatureProfile = {
  user_id?: string;
  signature_text: string;
  signature_image: string;
  stamp_image: string;
  updated_at?: string;
};

export const emptySignature = (name = ""): SignatureProfile => ({
  signature_text: name,
  signature_image: "",
  stamp_image: "",
});

export const hasSignature = (value?: SignatureProfile | null) =>
  Boolean(value && (value.signature_text.trim() || value.signature_image));

export function saveMySignature(value: SignatureProfile) {
  return letterRpc<SignatureProfile>("letter_gard_signature_save", {
    _data: {
      signature_text: value.signature_text,
      signature_image: value.signature_image,
      stamp_image: value.stamp_image,
    },
  });
}

export function readSignatureImage(file: File, maxWidth: number, maxHeight: number): Promise<string> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return Promise.reject(new Error("Use a PNG, JPG or WEBP image"));
  if (file.size > 2_000_000) return Promise.reject(new Error("Image must be under 2 MB"));
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Image could not be read"));
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error("Image could not be opened"));
      image.onload = () => {
        const scale = Math.min(1, maxWidth / image.width, maxHeight / image.height);
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        const context = canvas.getContext("2d");
        if (!context) return reject(new Error("Image could not be processed"));
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/png"));
      };
      image.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
