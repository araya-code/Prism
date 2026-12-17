import {
  ArrowDownUp, AudioLines, Braces, Combine, Contrast, Crop, FileArchive, FileDown, FileImage, FileText, FlipHorizontal2, FolderArchive,
  Frame, Images, KeyRound, Lock, LockOpen, PackageOpen, QrCode, RefreshCw, Repeat, RotateCw, Scaling, ScanText, Scissors,
  Binary, Calculator, Droplets, FileCode, Film, Signature, CaseSensitive, CircleUser, CodeXml, Fingerprint, Gauge, Grid2X2, Hash, Palette, Ruler,
  SquareSplitHorizontal, Stamp, Table2, Video, VolumeX, WholeWord, Wifi, type LucideIcon,
} from 'lucide-react'
import type { Category, Tool } from './catalog'

const icons: Record<string, LucideIcon> = {
  'merge-pdf': Combine,
  'split-pdf': SquareSplitHorizontal,
  'compress-pdf': FileDown,
  'rotate-pdf': RotateCw,
  'reorder-pdf': ArrowDownUp,
  'images-pdf': Images,
  'pdf-images': FileImage,
  'pdf-text': FileText,
  'watermark-pdf': Stamp,
  'number-pdf': Hash,
  'sign-pdf': Signature,
  'protect-pdf': Lock,
  'unlock-pdf': LockOpen,
  'resize-image': Scaling,
  'compress-image': FileArchive,
  'crop-image': Crop,
  'rotate-image': FlipHorizontal2,
  'convert-image': RefreshCw,
  'gray-image': Contrast,
  'pixelate-image': Grid2X2,
  'blur-image': Droplets,
  'round-image': CircleUser,
  'watermark-image': Stamp,
  'image-palette': Palette,
  'border-image': Frame,
  'ocr-image': ScanText,
  'compress-video': Video,
  'trim-media': Scissors,
  'extract-audio': AudioLines,
  'convert-media': Repeat,
  'mute-video': VolumeX,
  'resize-video': Scaling,
  'video-gif': FileImage,
  'speed-media': Gauge,
  'merge-video': Film,
  'csv-json': Braces,
  'create-zip': FolderArchive,
  'extract-zip': PackageOpen,
  'qr-code': QrCode,
  'password': KeyRound,
  'word-count': WholeWord,
  uuid: Fingerprint,
  'text-case': CaseSensitive,
  'unit-converter': Ruler,
  'number-base': Binary,
  cgpa: Calculator,
  'xml-json': CodeXml,
  'csv-xlsx': Table2,
  'markdown-html': FileCode,
  'wifi-qr': Wifi,
  'text-diff': SquareSplitHorizontal,
}

const tints: Record<Category, string> = { PDF: 'rose', Image: 'sky', Media: 'violet', 'File & Data': 'emerald' }

export function ToolIcon({ tool, size }: { tool: Tool; size: number }) {
  const Icon = icons[tool.id] ?? FileText
  return <div className={`tool-icon ${tints[tool.category]}`} aria-hidden="true"><Icon size={size} /></div>
}
