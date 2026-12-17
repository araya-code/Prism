import { numberBases, unitConversions } from './calculators'

export type Category = 'PDF' | 'Image' | 'Media' | 'File & Data'
export type Field = {
  key: string
  label: string
  initial: string
  options?: string[]
  type?: 'number' | 'password' | 'textarea' | 'signature'
  /** Show the field only while another field has this value. */
  when?: [key: string, value: string]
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
export const imageFormats = [...formats, 'bmp', 'ico']
const pdf = '.pdf,application/pdf'
const image = 'image/png,image/jpeg,image/webp,image/bmp,image/gif,.ico'
const media = 'video/*,audio/*,.mkv,.avi,.mov,.m4a,.aac'
const video = 'video/*,.mkv,.avi,.mov'
const quality = number('quality', 'Quality (1–100)', 80)
const password = value('password', 'Password', '', 'password')
export const tools: Tool[] = [
  { id: 'merge-pdf', name: 'Merge PDF', description: 'Combine PDFs in the order you choose.', category: 'PDF', accept: pdf, multiple: true, fields: [] },
  { id: 'split-pdf', name: 'Split PDF', description: 'Save each selected page as its own PDF.', category: 'PDF', accept: pdf, fields: [value('pages', 'Pages, e.g. 1–3, 5 (blank for all)')] },
  { id: 'compress-pdf', name: 'Compress PDF', description: 'Optimize PDF streams and remove unreferenced data.', category: 'PDF', accept: pdf, engine: 'qpdf', fields: [] },
  { id: 'rotate-pdf', name: 'Rotate PDF', description: 'Turn selected pages by 90, 180 or 270 degrees.', category: 'PDF', accept: pdf, fields: [option('angle', 'Degrees clockwise', ['90','180','270']), value('pages', 'Pages (blank for all)')] },
  { id: 'reorder-pdf', name: 'Rearrange PDF', description: 'Keep, remove or reorder pages using a page list.', category: 'PDF', accept: pdf, fields: [value('pages', 'New page order, e.g. 3, 1, 2')] },
  { id: 'images-pdf', name: 'Images to PDF', description: 'Turn photos or scans into a single PDF.', category: 'PDF', accept: image, multiple: true, fields: [] },
  { id: 'pdf-images', name: 'PDF to Images', description: 'Export selected pages as PNG or JPEG images.', category: 'PDF', accept: pdf, fields: [value('pages', 'Pages (blank for all)'), option('format', 'Output format', ['png', 'jpeg'])] },
  { id: 'pdf-text', name: 'Extract PDF Text', description: 'Save selectable text with page numbers.', category: 'PDF', accept: pdf, fields: [] },
  { id: 'watermark-pdf', name: 'Watermark PDF', description: 'Place a subtle text watermark on every page.', category: 'PDF', accept: pdf, fields: [value('text', 'Watermark text', 'DRAFT')] },
  { id: 'number-pdf', name: 'Add PDF Page Numbers', description: 'Number every page in a PDF from a starting number.', category: 'PDF', accept: pdf, fields: [number('start', 'Starting number', 1)] },
  { id: 'sign-pdf', name: 'Sign PDF', description: 'Draw or type your signature and place it on a page.', category: 'PDF', accept: pdf, fields: [value('signature', 'Signature', '', 'signature'), number('page', 'Page', 1), number('width', 'Signature width (5–100% of the page)', 25), number('x', 'From left (%)', 65), number('y', 'From top (%)', 80)] },
  { id: 'protect-pdf', name: 'Protect PDF', description: 'Encrypt a PDF with a password.', category: 'PDF', accept: pdf, engine: 'qpdf', fields: [password] },
  { id: 'unlock-pdf', name: 'Unlock PDF', description: 'Remove encryption using the existing password.', category: 'PDF', accept: pdf, engine: 'qpdf', fields: [password] },
  { id: 'resize-image', name: 'Resize Images', description: 'Set a width or a percentage and preserve the aspect ratio.', category: 'Image', accept: image, multiple: true, fields: [option('unit', 'Resize by', ['Width', 'Percentage']), { ...number('width', 'Width in pixels', 800), when: ['unit', 'Width'] }, { ...number('percent', 'Percentage (1–400)', 50), when: ['unit', 'Percentage'] }, option('format', 'Output format', formats), quality] },
  { id: 'compress-image', name: 'Compress Images', description: 'Reduce image size with JPEG or WebP encoding.', category: 'Image', accept: image, multiple: true, fields: [option('format', 'Output format', ['jpeg','webp']), quality] },
  { id: 'crop-image', name: 'Crop Image', description: 'Keep a rectangle from the original image.', category: 'Image', accept: image, fields: [number('x','Left in pixels',0), number('y','Top in pixels',0), number('width','Width in pixels',400), number('height','Height in pixels',300)] },
  { id: 'rotate-image', name: 'Rotate or Flip Images', description: 'Change orientation in a batch.', category: 'Image', accept: image, multiple: true, fields: [option('transform','Transform',['90° clockwise','180°','270° clockwise','Flip horizontally','Flip vertically'])] },
  { id: 'convert-image', name: 'Convert Images', description: 'Convert images to PNG, JPEG, WebP, BMP or a Windows icon (ICO).', category: 'Image', accept: image, multiple: true, fields: [option('format', 'Output format', imageFormats), quality] },
  { id: 'gray-image', name: 'Grayscale Images', description: 'Convert color images to grayscale.', category: 'Image', accept: image, multiple: true, fields: [] },
  { id: 'pixelate-image', name: 'Pixelate Images', description: 'Give an image a blocky effect without changing its dimensions.', category: 'Image', accept: image, multiple: true, fields: [number('block', 'Pixel size', 12)] },
  { id: 'blur-image', name: 'Blur Images', description: 'Soften an image or hide its details.', category: 'Image', accept: image, multiple: true, fields: [number('radius', 'Blur strength in pixels (1–100)', 8)] },
  { id: 'round-image', name: 'Round Profile Photo', description: 'Crop a centered circle with transparent corners.', category: 'Image', accept: image, multiple: true, fields: [] },
  { id: 'watermark-image', name: 'Watermark Images', description: 'Place text at the bottom of each image.', category: 'Image', accept: image, multiple: true, fields: [value('text', 'Watermark text', 'DRAFT')] },
  { id: 'image-palette', name: 'Extract Image Palette', description: 'List prominent image colors as hex codes.', category: 'Image', accept: image, fields: [number('count', 'Number of colors', 5)] },
  { id: 'border-image', name: 'Add Image Border', description: 'Frame an image with a solid color.', category: 'Image', accept: image, multiple: true, fields: [number('width','Border in pixels',20),value('color','Hex color','#ffffff')] },
  { id: 'ocr-image', name: 'Photo to Text', description: 'Extract English text from photos and screenshots.', category: 'Image', accept: image, multiple: true, engine: 'tesseract', fields: [] },
  { id: 'compress-video', name: 'Compress Video', description: 'Re-encode video as H.264 MP4 using a quality setting.', category: 'Media', accept: media, engine: 'ffmpeg', fields: [number('crf','CRF (18–40, higher means smaller)',28)] },
  { id: 'trim-media', name: 'Trim Media', description: 'Save a clip from an audio or video file.', category: 'Media', accept: media, engine: 'ffmpeg', fields: [number('start','Start in seconds',0), number('duration','Duration in seconds',10), option('format','Output format',['mp4','mp3','wav'])] },
  { id: 'extract-audio', name: 'Extract Audio', description: 'Save the audio track from a video as MP3.', category: 'Media', accept: media, engine: 'ffmpeg', fields: [] },
  { id: 'convert-media', name: 'Convert Media', description: 'Convert to MP4, MP3, WAV, OGG or AAC.', category: 'Media', accept: media, engine: 'ffmpeg', fields: [option('format','Output format',['mp4','mp3','wav','ogg','aac'])] },
  { id: 'mute-video', name: 'Mute Video', description: 'Export a video without an audio track.', category: 'Media', accept: media, engine: 'ffmpeg', fields: [] },
  { id: 'resize-video', name: 'Resize Video', description: 'Lower a video’s resolution while keeping its aspect ratio and audio.', category: 'Media', accept: media, engine: 'ffmpeg', fields: [option('height', 'Maximum height', ['720', '480', '360', '1080'])] },
  { id: 'video-gif', name: 'Video to GIF', description: 'Make an animated GIF from the start of a video.', category: 'Media', accept: media, engine: 'ffmpeg', fields: [number('seconds', 'Seconds (1–15)', 5), number('width', 'Maximum width (96–640)', 480)] },
  { id: 'speed-media', name: 'Change Playback Speed', description: 'Speed up or slow down a video or audio file while keeping the pitch.', category: 'Media', accept: media, engine: 'ffmpeg', fields: [number('speed', 'Speed multiplier (0.5–2)', 1.5), option('format', 'Output format', ['mp4', 'mp3', 'wav', 'ogg', 'aac'])] },
  { id: 'merge-video', name: 'Merge Videos', description: 'Join multiple video clips into one MP4 in the order you choose.', category: 'Media', accept: video, multiple: true, engine: 'ffmpeg', fields: [] },
  { id: 'csv-json', name: 'CSV ↔ JSON', description: 'Convert CSV with headers or a JSON array of objects.', category: 'File & Data', accept: '.csv,.json,text/csv,application/json', fields: [] },
  { id: 'create-zip', name: 'Create ZIP', description: 'Bundle multiple files into one archive.', category: 'File & Data', accept: '*', multiple: true, fields: [] },
  { id: 'extract-zip', name: 'Extract ZIP', description: 'List files in a ZIP and save them individually.', category: 'File & Data', accept: '.zip,application/zip', fields: [] },
  { id: 'qr-code', name: 'Generate QR Code', description: 'Create a PNG QR code from a URL or text.', category: 'File & Data', fields: [value('text', 'Text or URL', '', 'textarea')] },
  { id: 'password', name: 'Generate Password', description: 'Generate a password using device randomness.', category: 'File & Data', fields: [number('length','Length (12–128)',24)] },
  { id: 'word-count', name: 'Word Count', description: 'Count words, characters and reading time.', category: 'File & Data', fields: [value('text','Text', '', 'textarea')] },
  { id: 'uuid', name: 'Generate UUID', description: 'Create random version 4 identifiers offline.', category: 'File & Data', fields: [number('count', 'Number of UUIDs', 1)] },
  { id: 'text-case', name: 'Convert Text Case', description: 'Convert text to uppercase, lowercase, title case, camelCase or snake_case.', category: 'File & Data', fields: [value('text', 'Text', '', 'textarea'), option('format', 'Case', ['UPPERCASE', 'lowercase', 'Title Case', 'camelCase', 'snake_case'])] },
  { id: 'unit-converter', name: 'Unit Converter', description: 'Convert lengths, weights and temperatures.', category: 'File & Data', fields: [value('amount', 'Value', '1'), option('conversion', 'Conversion', unitConversions)] },
  { id: 'number-base', name: 'Number Base Converter', description: 'Convert integers between binary, octal, decimal and hexadecimal.', category: 'File & Data', fields: [
    value('amount', 'Integer', '10'), option('source', 'From base', ['Decimal', ...numberBases.filter(base => base !== 'Decimal')]), option('target', 'To base', numberBases),
  ] },
  { id: 'cgpa', name: 'CGPA Calculator', description: 'Enter credits and a grade point, separated by a comma, for each course on its own line.', category: 'File & Data', fields: [value('grades', 'Credits, grade point', '', 'textarea'), number('scale', 'Maximum grade point', 10)] },
  { id: 'xml-json', name: 'XML ↔ JSON', description: 'Export XML elements, attributes and text as JSON. Convert the same JSON structure back to XML.', category: 'File & Data', accept: '.xml,.json,application/xml,text/xml,application/json', fields: [] },
  { id: 'csv-xlsx', name: 'CSV ↔ Excel', description: 'Make an Excel workbook from a CSV, or export the first worksheet as a CSV.', category: 'File & Data', accept: '.csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', fields: [] },
  { id: 'markdown-html', name: 'Markdown to HTML', description: 'Write Markdown with a live preview and save it as a web page.', category: 'File & Data', fields: [value('text', 'Markdown', '', 'textarea')] },
  { id: 'wifi-qr', name: 'Wi-Fi QR Code', description: 'Create a Wi-Fi QR image. Anyone who scans it can see or use the network credentials.', category: 'File & Data', fields: [
    value('ssid', 'Network name'), option('security', 'Security', ['WPA/WPA2 Personal', 'Open network']),
    password, option('hidden', 'Hidden network', ['No', 'Yes']),
  ] },
  { id: 'text-diff', name: 'Compare Text', description: 'Compare two versions side by side and highlight added and removed lines.', category: 'File & Data', fields: [
    value('before', 'Original text', '', 'textarea'), value('after', 'Revised text', '', 'textarea'),
  ] },
]
export const categories = ['All tools', 'PDF', 'Image', 'Media', 'File & Data'] as const
export function defaults(tool: Tool) {
  return Object.fromEntries(tool.fields.map(({ key, initial }) => [key, initial]))
}
