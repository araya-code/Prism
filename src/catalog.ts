export type Category = 'PDF' | 'Image' | 'Media' | 'File & Data'
export type Field = {
  key: string
  label: string
  initial: string
  options?: string[]
  type?: 'number' | 'password' | 'textarea'
}
const option = (key: string, label: string, options: string[]): Field => ({ key, label, initial: options[0], options })
const number = (key: string, label: string, initial: number): Field => ({ key, label, initial: String(initial), type: 'number' })
const value = (key: string, label: string, initial = '', type?: Field['type']): Field => ({ key, label, initial, type })
export const formats = ['png', 'jpeg', 'webp']
export type Tool = {
  id: string
  name: string
  description: string
  category: Category
  accept?: string
  multiple?: boolean
  engine?: 'qpdf' | 'ffmpeg' | 'tesseract'
  fields: Field[]
}
const pdf = '.pdf,application/pdf'
const image = 'image/png,image/jpeg,image/webp,image/bmp,image/gif,.ico'
const media = 'video/*,audio/*,.mkv,.avi,.mov,.m4a,.aac'
const quality = number('quality', 'Quality (1–100)', 80)
const password = value('password', 'Password', '', 'password')
export const tools: Tool[] = [
  { id: 'merge-pdf', name: 'Merge PDF', description: 'Combine PDFs in the order you choose.', category: 'PDF', accept: pdf, multiple: true, fields: [] },
  { id: 'split-pdf', name: 'Split PDF', description: 'Save each selected page as its own PDF.', category: 'PDF', accept: pdf, fields: [value('pages', 'Pages, e.g. 1–3, 5 (blank for all)')] },
  { id: 'compress-pdf', name: 'Compress PDF', description: 'Optimize PDF streams and remove unreferenced data.', category: 'PDF', accept: pdf, engine: 'qpdf', fields: [] },
  { id: 'rotate-pdf', name: 'Rotate PDF', description: 'Turn selected pages by 90, 180 or 270 degrees.', category: 'PDF', accept: pdf, fields: [option('angle', 'Degrees clockwise', ['90','180','270']), value('pages', 'Pages (blank for all)')] },
  { id: 'reorder-pdf', name: 'Rearrange PDF', description: 'Keep, remove or reorder pages using a page list.', category: 'PDF', accept: pdf, fields: [value('pages', 'New page order, e.g. 3, 1, 2')] },
  { id: 'images-pdf', name: 'Images to PDF', description: 'Turn photos or scans into a single PDF.', category: 'PDF', accept: image, multiple: true, fields: [] },
  { id: 'pdf-images', name: 'PDF to Images', description: 'Export selected pages as PNG images.', category: 'PDF', accept: pdf, fields: [value('pages', 'Pages (blank for all)')] },
  { id: 'pdf-text', name: 'Extract PDF Text', description: 'Save selectable text with page numbers.', category: 'PDF', accept: pdf, fields: [] },
  { id: 'watermark-pdf', name: 'Watermark PDF', description: 'Place a subtle text watermark on every page.', category: 'PDF', accept: pdf, fields: [value('text', 'Watermark text', 'DRAFT')] },
  { id: 'protect-pdf', name: 'Protect PDF', description: 'Encrypt a PDF with a password.', category: 'PDF', accept: pdf, engine: 'qpdf', fields: [password] },
  { id: 'unlock-pdf', name: 'Unlock PDF', description: 'Remove encryption using the existing password.', category: 'PDF', accept: pdf, engine: 'qpdf', fields: [password] },
  { id: 'resize-image', name: 'Resize Images', description: 'Set the width and preserve the aspect ratio.', category: 'Image', accept: image, multiple: true, fields: [number('width', 'Width in pixels', 800), option('format', 'Output format', formats), quality] },
  { id: 'compress-image', name: 'Compress Images', description: 'Reduce image size with JPEG or WebP encoding.', category: 'Image', accept: image, multiple: true, fields: [option('format', 'Output format', ['jpeg','webp']), quality] },
  { id: 'crop-image', name: 'Crop Image', description: 'Keep a rectangle from the original image.', category: 'Image', accept: image, fields: [number('x','Left in pixels',0), number('y','Top in pixels',0), number('width','Width in pixels',400), number('height','Height in pixels',300)] },
  { id: 'rotate-image', name: 'Rotate or Flip Images', description: 'Change orientation in a batch.', category: 'Image', accept: image, multiple: true, fields: [option('transform','Transform',['90° clockwise','180°','270° clockwise','Flip horizontally','Flip vertically'])] },
  { id: 'convert-image', name: 'Convert Images', description: 'Convert images to PNG, JPEG or WebP.', category: 'Image', accept: image, multiple: true, fields: [option('format', 'Output format', formats), quality] },
  { id: 'gray-image', name: 'Grayscale Images', description: 'Convert color images to grayscale.', category: 'Image', accept: image, multiple: true, fields: [] },
  { id: 'border-image', name: 'Add Image Border', description: 'Frame an image with a solid color.', category: 'Image', accept: image, multiple: true, fields: [number('width','Border in pixels',20),value('color','Hex color','#ffffff')] },
  { id: 'ocr-image', name: 'Photo to Text', description: 'Extract English text from photos and screenshots.', category: 'Image', accept: image, multiple: true, engine: 'tesseract', fields: [] },
  { id: 'compress-video', name: 'Compress Video', description: 'Re-encode video as H.264 MP4 using a quality setting.', category: 'Media', accept: media, engine: 'ffmpeg', fields: [number('crf','CRF (18–40, higher means smaller)',28)] },
  { id: 'trim-media', name: 'Trim Media', description: 'Save a clip from an audio or video file.', category: 'Media', accept: media, engine: 'ffmpeg', fields: [number('start','Start in seconds',0), number('duration','Duration in seconds',10), option('format','Output format',['mp4','mp3','wav'])] },
  { id: 'extract-audio', name: 'Extract Audio', description: 'Save the audio track from a video as MP3.', category: 'Media', accept: media, engine: 'ffmpeg', fields: [] },
  { id: 'convert-media', name: 'Convert Media', description: 'Convert to MP4, MP3, WAV, OGG or AAC.', category: 'Media', accept: media, engine: 'ffmpeg', fields: [option('format','Output format',['mp4','mp3','wav','ogg','aac'])] },
  { id: 'mute-video', name: 'Mute Video', description: 'Export a video without an audio track.', category: 'Media', accept: media, engine: 'ffmpeg', fields: [] },
  { id: 'csv-json', name: 'CSV ↔ JSON', description: 'Convert CSV with headers or a JSON array of objects.', category: 'File & Data', accept: '.csv,.json,text/csv,application/json', fields: [] },
  { id: 'create-zip', name: 'Create ZIP', description: 'Bundle multiple files into one archive.', category: 'File & Data', accept: '*', multiple: true, fields: [] },
  { id: 'extract-zip', name: 'Extract ZIP', description: 'List files in a ZIP and save them individually.', category: 'File & Data', accept: '.zip,application/zip', fields: [] },
  { id: 'qr-code', name: 'Generate QR Code', description: 'Create a PNG QR code from a URL or text.', category: 'File & Data', fields: [value('text', 'Text or URL', '', 'textarea')] },
  { id: 'password', name: 'Generate Password', description: 'Generate a password using device randomness.', category: 'File & Data', fields: [number('length','Length (12–128)',24)] },
  { id: 'word-count', name: 'Word Count', description: 'Count words, characters and reading time.', category: 'File & Data', fields: [value('text','Text', '', 'textarea')] },
]
export const categories = ['All tools', 'PDF', 'Image', 'Media', 'File & Data'] as const
export function defaults(tool: Tool) {
  return Object.fromEntries(tool.fields.map(({ key, initial }) => [key, initial]))
}
