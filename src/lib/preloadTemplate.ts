/** The closed envelope of the Layar template: cover photo and the two corner ornaments. Served from public/ so the URLs never change. */
export const LAYAR_IMAGES = ['/media/layar/cover-poster.webp', '/media/layar/corner-tl.webp', '/media/layar/corner-br.webp'] as const;

const KEY = 'invitation-template';

/**
 * Called as soon as the invitation data says which template it is, in parallel with the template's own code, so the cover
 * photo is already coming when that code arrives. Also remembered, so next visit index.html can start the fetch even earlier.
 */
export function rememberTemplate(templateId: string) {
  if (templateId === 'layar') for (const src of LAYAR_IMAGES) new Image().src = src;
  try {
    localStorage.setItem(KEY, templateId);
  } catch {
    /* private mode: only the early hint is lost */
  }
}
