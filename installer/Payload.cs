// Single-file Prism Setup: the install files packed inside the setup exe itself.
// Layout of Prism-Setup-x.y.z.exe:
//   [setup exe] ["PRISMPK2"][int32 index length][index][xz stream][stored files][int64 payload offset][int64 payload length]["PRISMEND"]
// Index: int32 format, int32 file count, per file (string relative path, int64 length, int64 last-write UTC ticks,
//        uint32 CRC-32, byte stored), int64 xz stream length.
// Packed files come first, in index order, as one solid xz stream (LZMA2, made by 7-Zip at build time). Files that do
// not compress (the WebView2 installer) follow as plain bytes. The LZMA2 decoder below is self-contained C#, so a clean
// PC needs nothing extra. Every file is checked against its CRC-32 while it is unpacked, and PrismPack decodes the whole
// payload once more at build time, so a damaged download or a decoder fault is always caught, never installed.
// Shared by Prism-Setup.exe (reader) and PrismPack.exe (writer).
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Threading;

namespace PrismSetup
{
    class PayloadException : Exception
    {
        public PayloadException(string message) : base(message) { }
    }

    static class Crc32
    {
        static readonly uint[] table = Make();
        static uint[] Make()
        {
            uint[] t = new uint[256];
            for (uint i = 0; i < 256; i++)
            {
                uint c = i;
                for (int k = 0; k < 8; k++) c = (c & 1) != 0 ? 0xEDB88320u ^ (c >> 1) : c >> 1;
                t[i] = c;
            }
            return t;
        }
        // Running form: start with 0xFFFFFFFF, finish with ^ 0xFFFFFFFF.
        public static uint Update(uint c, byte[] data, int offset, int count)
        {
            for (int i = offset, end = offset + count; i < end; i++) c = table[(c ^ data[i]) & 0xFF] ^ (c >> 8);
            return c;
        }
        public static uint Of(byte[] data, int offset, int count) { return Update(0xFFFFFFFFu, data, offset, count) ^ 0xFFFFFFFFu; }
    }

    class PackedFile
    {
        public string Relative;
        public long Length, Ticks;
        public uint Crc;
        public bool Stored;
    }

    // Reads a limited region of a stream through a buffer, one byte at a time (what the range decoder needs).
    sealed class RegionReader
    {
        readonly Stream s;
        readonly byte[] buf = new byte[1 << 20];
        long left;
        int pos, end;
        long consumedBefore;

        public RegionReader(Stream s, long length) { this.s = s; left = length; }

        public long Position { get { return consumedBefore + pos; } }

        public int ReadByte()
        {
            if (pos == end)
            {
                if (left <= 0) throw PayloadInfo.Damaged();
                consumedBefore += end;
                int n = s.Read(buf, 0, (int)Math.Min(buf.Length, left));
                if (n <= 0) throw PayloadInfo.Damaged();
                left -= n;
                pos = 0;
                end = n;
            }
            return buf[pos++];
        }

        public void Read(byte[] into, int count) { for (int i = 0; i < count; i++) into[i] = (byte)ReadByte(); }

        public long ReadVarint()
        {
            long v = 0;
            for (int i = 0; i < 9; i++)
            {
                int b = ReadByte();
                v |= (long)(b & 0x7F) << (7 * i);
                if ((b & 0x80) == 0) { if (b == 0 && i > 0) throw PayloadInfo.Damaged(); return v; }
            }
            throw PayloadInfo.Damaged();
        }
    }

    interface IByteSink
    {
        void Write(byte[] data, int offset, int count);
    }

    // LZMA2 inside an .xz container (single LZMA2 filter, as 7-Zip writes it with -txz). Follows the public xz and
    // LZMA specifications (the LZMA SDK is in the public domain). The xz integrity field is skipped: every file has its
    // own CRC-32 in Prism's index, checked by the sink.
    sealed class XzDecoder
    {
        const int States = 12, PosStatesMax = 16, Top = 1 << 24;
        readonly RegionReader input;
        readonly IByteSink sink;
        public Func<bool> Cancelled = delegate { return false; };

        // Range decoder
        uint range, code;
        // Dictionary (circular window)
        byte[] win;
        int winSize, winPos, flushPos;
        long sinceReset;
        // LZMA model
        int lc, lp, pb;
        uint state, rep0, rep1, rep2, rep3;
        ushort[] isMatch = new ushort[States * PosStatesMax], isRep = new ushort[States], isRepG0 = new ushort[States],
            isRepG1 = new ushort[States], isRepG2 = new ushort[States], isRep0Long = new ushort[States * PosStatesMax],
            posSlot = new ushort[4 * 64], specPos = new ushort[114], align = new ushort[16], literal;
        ushort[] lenChoice = new ushort[2], lenLow = new ushort[PosStatesMax * 8], lenMid = new ushort[PosStatesMax * 8], lenHigh = new ushort[256];
        ushort[] repChoice = new ushort[2], repLow = new ushort[PosStatesMax * 8], repMid = new ushort[PosStatesMax * 8], repHigh = new ushort[256];

        public long Output;

        public XzDecoder(RegionReader input, IByteSink sink) { this.input = input; this.sink = sink; }

        public void Run()
        {
            byte[] header = new byte[12];
            input.Read(header, 12);
            if (header[0] != 0xFD || header[1] != '7' || header[2] != 'z' || header[3] != 'X' || header[4] != 'Z' || header[5] != 0
                || header[6] != 0 || header[7] > 0x0F || BitConverter.ToUInt32(header, 8) != Crc32.Of(header, 6, 2))
                throw PayloadInfo.Damaged();
            int checkType = header[7];
            int checkSize = checkType == 0 ? 0 : 4 << ((checkType - 1) / 3);
            while (true)
            {
                long blockStart = input.Position;
                int first = input.ReadByte();
                if (first == 0) break; // the xz index follows: all blocks are done
                int headerSize = (first + 1) * 4;
                byte[] h = new byte[headerSize];
                h[0] = (byte)first;
                for (int i = 1; i < headerSize; i++) h[i] = (byte)input.ReadByte();
                if (BitConverter.ToUInt32(h, headerSize - 4) != Crc32.Of(h, 0, headerSize - 4)) throw PayloadInfo.Damaged();
                ParseBlockHeader(h, headerSize);
                DecodeLzma2();
                while ((input.Position - blockStart) % 4 != 0) if (input.ReadByte() != 0) throw PayloadInfo.Damaged();
                for (int i = 0; i < checkSize; i++) input.ReadByte();
            }
        }

        void ParseBlockHeader(byte[] h, int size)
        {
            int flags = h[1];
            if ((flags & 0x3C) != 0 || (flags & 3) != 0) throw PayloadInfo.Damaged(); // exactly one filter, no reserved bits
            int p = 2;
            if ((flags & 0x40) != 0) Varint(h, ref p, size);
            if ((flags & 0x80) != 0) Varint(h, ref p, size);
            long id = Varint(h, ref p, size), propsSize = Varint(h, ref p, size);
            if (id != 0x21 || propsSize != 1 || p >= size - 4) throw PayloadInfo.Damaged();
            int prop = h[p++];
            if (prop > 40) throw PayloadInfo.Damaged();
            long dict = prop == 40 ? 0xFFFFFFFFL : (2L | (prop & 1)) << (prop / 2 + 11);
            if (dict > 1L << 30) throw PayloadInfo.Damaged();
            for (; p < size - 4; p++) if (h[p] != 0) throw PayloadInfo.Damaged();
            int want = (int)Math.Max(dict, 1 << 16);
            if (win == null || win.Length < want) win = new byte[want];
            winSize = want;
        }

        static long Varint(byte[] h, ref int p, int size)
        {
            long v = 0;
            for (int i = 0; i < 9; i++)
            {
                if (p >= size - 4) throw PayloadInfo.Damaged();
                int b = h[p++];
                v |= (long)(b & 0x7F) << (7 * i);
                if ((b & 0x80) == 0) return v;
            }
            throw PayloadInfo.Damaged();
        }

        void DecodeLzma2()
        {
            bool needDict = true, needProps = true;
            winPos = 0; flushPos = 0; sinceReset = 0;
            while (true)
            {
                if (Cancelled()) throw new CancelledException();
                int c = input.ReadByte();
                if (c == 0) { Flush(); return; }
                if (c == 1 || c == 2)
                {
                    if (c == 1) { Flush(); ResetDict(); needDict = false; }
                    else if (needDict) throw PayloadInfo.Damaged();
                    int size = ((input.ReadByte() << 8) | input.ReadByte()) + 1;
                    for (int i = 0; i < size; i++) Put((byte)input.ReadByte());
                    Flush();
                    continue;
                }
                if (c < 0x80) throw PayloadInfo.Damaged();
                int unpacked = ((c & 0x1F) << 16) + (input.ReadByte() << 8) + input.ReadByte() + 1;
                int packed = (input.ReadByte() << 8) + input.ReadByte() + 1;
                int mode = (c >> 5) & 3;
                if (mode == 3) { Flush(); ResetDict(); needDict = false; }
                else if (needDict) throw PayloadInfo.Damaged();
                if (mode >= 2) { SetProps(input.ReadByte()); needProps = false; }
                else if (needProps) throw PayloadInfo.Damaged();
                if (mode >= 1) ResetState();
                long before = input.Position;
                DecodeChunk(unpacked);
                if (input.Position - before != packed || code != 0) throw PayloadInfo.Damaged();
                Flush();
            }
        }

        void ResetDict() { winPos = 0; flushPos = 0; sinceReset = 0; }

        void SetProps(int b)
        {
            if (b >= 9 * 5 * 5) throw PayloadInfo.Damaged();
            lc = b % 9; b /= 9; lp = b % 5; pb = b / 5;
            if (lc + lp > 4) throw PayloadInfo.Damaged();
            int n = 0x300 << (lc + lp);
            if (literal == null || literal.Length != n) literal = new ushort[n];
        }

        static void Init(ushort[] p) { for (int i = 0; i < p.Length; i++) p[i] = 1024; }

        void ResetState()
        {
            foreach (ushort[] p in new ushort[][] { isMatch, isRep, isRepG0, isRepG1, isRepG2, isRep0Long, posSlot, specPos, align, literal,
                lenChoice, lenLow, lenMid, lenHigh, repChoice, repLow, repMid, repHigh }) Init(p);
            state = 0; rep0 = rep1 = rep2 = rep3 = 0;
        }

        int Bit(ushort[] p, int i)
        {
            uint prob = p[i];
            uint bound = (range >> 11) * prob;
            int bit;
            if (code < bound) { range = bound; p[i] = (ushort)(prob + ((2048 - prob) >> 5)); bit = 0; }
            else { range -= bound; code -= bound; p[i] = (ushort)(prob - (prob >> 5)); bit = 1; }
            if (range < Top) { range <<= 8; code = (code << 8) | (uint)input.ReadByte(); }
            return bit;
        }

        int Tree(ushort[] p, int offset, int bits)
        {
            int m = 1;
            for (int i = 0; i < bits; i++) m = (m << 1) | Bit(p, offset + m);
            return m - (1 << bits);
        }

        int ReverseTree(ushort[] p, int offset, int bits)
        {
            int m = 1, symbol = 0;
            for (int i = 0; i < bits; i++)
            {
                int bit = Bit(p, offset + m);
                m = (m << 1) | bit;
                symbol |= bit << i;
            }
            return symbol;
        }

        uint DirectBits(int count)
        {
            uint result = 0;
            for (; count > 0; count--)
            {
                range >>= 1;
                uint t = (code - range) >> 31; // 1 when code < range
                code -= range & (t - 1);
                result = (result << 1) | (1 - t);
                if (range < Top) { range <<= 8; code = (code << 8) | (uint)input.ReadByte(); }
            }
            return result;
        }

        int Length(ushort[] choice, ushort[] low, ushort[] mid, ushort[] high, int posState)
        {
            if (Bit(choice, 0) == 0) return Tree(low, posState << 3, 3);
            if (Bit(choice, 1) == 0) return 8 + Tree(mid, posState << 3, 3);
            return 16 + Tree(high, 0, 8);
        }

        uint Distance(int len)
        {
            int lenState = len < 4 ? len : 3;
            int slot = Tree(posSlot, lenState << 6, 6);
            if (slot < 4) return (uint)slot;
            int direct = (slot >> 1) - 1;
            uint dist = (uint)(2 | (slot & 1)) << direct;
            if (slot < 14) return dist + (uint)ReverseTree(specPos, (int)dist - slot - 1, direct);
            dist += DirectBits(direct - 4) << 4;
            return dist + (uint)ReverseTree(align, 0, 4);
        }

        byte GetByte(uint dist)
        {
            int i = winPos - (int)dist;
            if (i < 0) i += winSize;
            return win[i];
        }

        void Put(byte b)
        {
            win[winPos++] = b;
            sinceReset++;
            if (winPos == winSize) Flush();
        }

        void Flush()
        {
            if (winPos > flushPos)
            {
                sink.Write(win, flushPos, winPos - flushPos);
                Output += winPos - flushPos;
            }
            flushPos = winPos;
            if (winPos == winSize) { winPos = 0; flushPos = 0; }
        }

        void DecodeChunk(int unpacked)
        {
            if (input.ReadByte() != 0) throw PayloadInfo.Damaged();
            code = 0;
            range = 0xFFFFFFFFu;
            for (int i = 0; i < 4; i++) code = (code << 8) | (uint)input.ReadByte();
            long end = sinceReset + unpacked;
            int pbMask = (1 << pb) - 1, lpMask = (1 << lp) - 1;
            while (sinceReset < end)
            {
                int posState = (int)sinceReset & pbMask;
                if (Bit(isMatch, ((int)state << 4) + posState) == 0)
                {
                    int prev = sinceReset > 0 ? GetByte(1) : 0;
                    int baseIndex = 0x300 * ((((int)sinceReset & lpMask) << lc) + (prev >> (8 - lc)));
                    int symbol = 1;
                    if (state < 7)
                    {
                        do symbol = (symbol << 1) | Bit(literal, baseIndex + symbol); while (symbol < 0x100);
                    }
                    else
                    {
                        if (rep0 >= sinceReset) throw PayloadInfo.Damaged();
                        int matchByte = GetByte(rep0 + 1);
                        do
                        {
                            int matchBit = (matchByte >> 7) & 1;
                            matchByte <<= 1;
                            int bit = Bit(literal, baseIndex + ((1 + matchBit) << 8) + symbol);
                            symbol = (symbol << 1) | bit;
                            if (matchBit != bit)
                            {
                                while (symbol < 0x100) symbol = (symbol << 1) | Bit(literal, baseIndex + symbol);
                                break;
                            }
                        } while (symbol < 0x100);
                    }
                    Put((byte)symbol);
                    state = state < 4 ? 0 : state < 10 ? state - 3 : state - 6;
                    continue;
                }
                int len;
                if (Bit(isRep, (int)state) == 1)
                {
                    if (sinceReset == 0) throw PayloadInfo.Damaged();
                    if (Bit(isRepG0, (int)state) == 0)
                    {
                        if (Bit(isRep0Long, ((int)state << 4) + posState) == 0)
                        {
                            if (rep0 >= sinceReset) throw PayloadInfo.Damaged();
                            state = state < 7 ? 9u : 11u;
                            Put(GetByte(rep0 + 1));
                            continue;
                        }
                    }
                    else
                    {
                        uint dist;
                        if (Bit(isRepG1, (int)state) == 0) dist = rep1;
                        else
                        {
                            if (Bit(isRepG2, (int)state) == 0) dist = rep2;
                            else { dist = rep3; rep3 = rep2; }
                            rep2 = rep1;
                        }
                        rep1 = rep0;
                        rep0 = dist;
                    }
                    len = Length(repChoice, repLow, repMid, repHigh, posState);
                    state = state < 7 ? 8u : 11u;
                }
                else
                {
                    rep3 = rep2; rep2 = rep1; rep1 = rep0;
                    len = Length(lenChoice, lenLow, lenMid, lenHigh, posState);
                    state = state < 7 ? 7u : 10u;
                    rep0 = Distance(len);
                }
                len += 2;
                if (rep0 >= sinceReset || rep0 >= (uint)winSize || len > end - sinceReset) throw PayloadInfo.Damaged();
                int src = winPos - (int)rep0 - 1;
                if (src < 0) src += winSize;
                for (; len > 0; len--)
                {
                    win[winPos++] = win[src++];
                    if (src == winSize) src = 0;
                    sinceReset++;
                    if (winPos == winSize) Flush();
                }
            }
        }
    }

    class PayloadInfo
    {
        public const string Head = "PRISMPK2", Tail = "PRISMEND";
        public const int Format = 2, TrailerSize = 24;

        public string Exe;
        public long Offset, Length, DataStart, XzLength, PackedTotal, StoredTotal, Total;
        public List<PackedFile> Files = new List<PackedFile>();

        public static PayloadException Damaged()
        {
            return new PayloadException("This Prism Setup file is damaged or incomplete.\n\nDownload Prism-Setup again and run the new copy.");
        }

        // null: no payload inside the exe (a plain Prism-Setup.exe). Throws PayloadException when one is there but damaged.
        public static PayloadInfo Find(string exe)
        {
            using (FileStream f = new FileStream(exe, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
            {
                if (f.Length < TrailerSize + 64) return null;
                byte[] trailer = new byte[TrailerSize];
                f.Seek(-TrailerSize, SeekOrigin.End);
                ReadExactly(f, trailer, TrailerSize);
                if (Encoding.ASCII.GetString(trailer, 16, 8) != Tail) return null;
                PayloadInfo p = new PayloadInfo();
                p.Exe = exe;
                p.Offset = BitConverter.ToInt64(trailer, 0);
                p.Length = BitConverter.ToInt64(trailer, 8);
                if (p.Offset < 512 || p.Length < 16 || p.Offset + p.Length + TrailerSize != f.Length) throw Damaged();
                f.Seek(p.Offset, SeekOrigin.Begin);
                byte[] head = new byte[12];
                ReadExactly(f, head, 12);
                if (Encoding.ASCII.GetString(head, 0, 8) != Head) throw Damaged();
                int indexLength = BitConverter.ToInt32(head, 8);
                if (indexLength < 16 || indexLength > 16 << 20 || 12L + indexLength > p.Length) throw Damaged();
                byte[] index = new byte[indexLength];
                ReadExactly(f, index, indexLength);
                p.DataStart = p.Offset + 12 + indexLength;
                try { p.ReadIndex(index); }
                catch (PayloadException) { throw; }
                catch (Exception) { throw Damaged(); }
                return p;
            }
        }

        void ReadIndex(byte[] index)
        {
            using (BinaryReader r = new BinaryReader(new MemoryStream(index), Encoding.UTF8))
            {
                if (r.ReadInt32() != Format) throw new PayloadException("This Prism Setup file was made by a different version of Setup. Download Prism-Setup again.");
                int count = r.ReadInt32();
                if (count < 1 || count > 200000) throw Damaged();
                bool seenStored = false;
                for (int i = 0; i < count; i++)
                {
                    PackedFile file = new PackedFile();
                    file.Relative = r.ReadString();
                    file.Length = r.ReadInt64();
                    file.Ticks = r.ReadInt64();
                    file.Crc = r.ReadUInt32();
                    byte stored = r.ReadByte();
                    if (file.Length < 0 || stored > 1) throw Damaged();
                    file.Stored = stored == 1;
                    if (file.Stored) { seenStored = true; StoredTotal += file.Length; }
                    else { if (seenStored) throw Damaged(); PackedTotal += file.Length; }
                    Files.Add(file);
                }
                XzLength = r.ReadInt64();
                if (r.BaseStream.Position != index.Length) throw Damaged();
                Total = PackedTotal + StoredTotal;
                if (XzLength < 0 || (PackedTotal > 0 && XzLength < 32) || DataStart + XzLength + StoredTotal != Offset + Length) throw Damaged();
            }
        }

        public static void ReadExactly(Stream s, byte[] buffer, int count)
        {
            int done = 0;
            while (done < count)
            {
                int n = s.Read(buffer, done, count - done);
                if (n <= 0) throw Damaged();
                done += n;
            }
        }

        // The full path for an archived name, only ever inside root. Anything else (.., C:, \\server, rooted) is refused.
        public static string SafeTarget(string root, string relative)
        {
            string rootFull = Path.GetFullPath(root).TrimEnd('\\') + "\\";
            if (string.IsNullOrEmpty(relative) || relative.Length > 240 || relative.IndexOf(':') >= 0 || relative.IndexOfAny(Path.GetInvalidPathChars()) >= 0
                || relative.StartsWith("\\") || relative.StartsWith("/") || Path.IsPathRooted(relative))
                throw Damaged();
            foreach (string part in relative.Split('\\', '/'))
                if (part.Length == 0 || part == "." || part == ".." || part.Trim().Length == 0 || part.EndsWith(".") || part.EndsWith(" ")) throw Damaged();
            string full = Path.GetFullPath(Path.Combine(rootFull, relative));
            if (!full.StartsWith(rootFull, StringComparison.OrdinalIgnoreCase) || full.Length <= rootFull.Length) throw Damaged();
            return full;
        }

        // Copies only the setup program (without the packed files), for the small Uninstall.exe.
        public static void CopyStub(string self, string dest)
        {
            PayloadInfo p = null;
            try { p = Find(self); } catch (PayloadException) { }
            if (File.Exists(dest)) File.SetAttributes(dest, FileAttributes.Normal);
            if (p == null) { File.Copy(self, dest, true); return; }
            using (FileStream input = new FileStream(self, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
            using (FileStream output = new FileStream(dest, FileMode.Create, FileAccess.Write, FileShare.None))
                CopyBytes(input, output, p.Offset, null);
        }

        public static void CopyBytes(Stream input, Stream output, long count, Action<byte[], int> each)
        {
            byte[] buffer = new byte[1 << 20];
            while (count > 0)
            {
                int n = input.Read(buffer, 0, (int)Math.Min(buffer.Length, count));
                if (n <= 0) throw Damaged();
                if (output != null) output.Write(buffer, 0, n);
                if (each != null) each(buffer, n);
                count -= n;
            }
        }
    }

    // Receives the unpacked bytes in index order and writes them to files under Root (or only checks them when Root is null).
    sealed class FileSplitter : IByteSink
    {
        readonly PayloadInfo info;
        readonly string root;
        readonly Unpacker owner;
        int index;
        long left;
        uint crc;
        FileStream output;

        public FileSplitter(PayloadInfo info, string root, Unpacker owner) { this.info = info; this.root = root; this.owner = owner; }

        public int Index { get { return index; } }

        public void Write(byte[] data, int offset, int count)
        {
            while (count > 0)
            {
                Open();
                if (left == 0) throw PayloadInfo.Damaged(); // more data than files
                int n = (int)Math.Min(left, count);
                crc = Crc32.Update(crc, data, offset, n);
                if (output != null) output.Write(data, offset, n);
                offset += n; count -= n; left -= n;
                if (owner != null) Interlocked.Add(ref owner.Done, n);
                if (left == 0) Close();
            }
            if (owner != null && owner.Cancel) throw new CancelledException();
        }

        // Moves on to the next file that still needs data; empty files on the way are finished straight away.
        void Open()
        {
            while (output == null && left == 0 && index < info.Files.Count)
            {
                StartFile();
                if (left == 0) Close(); else return;
            }
        }

        void StartFile()
        {
            PackedFile f = info.Files[index];
            crc = 0xFFFFFFFFu;
            left = f.Length;
            if (root != null)
            {
                string path = PayloadInfo.SafeTarget(root, f.Relative);
                Directory.CreateDirectory(Path.GetDirectoryName(path));
                output = new FileStream(path, FileMode.Create, FileAccess.Write, FileShare.None, 1 << 20);
            }
        }

        void Close()
        {
            PackedFile f = info.Files[index];
            if ((crc ^ 0xFFFFFFFFu) != f.Crc) { DisposeOutput(); throw PayloadInfo.Damaged(); }
            if (output != null)
            {
                string path = output.Name;
                output.Dispose();
                output = null;
                try { File.SetLastWriteTimeUtc(path, new DateTime(f.Ticks, DateTimeKind.Utc)); } catch (ArgumentException) { }
            }
            index++;
        }

        // Finishes empty files that sit at a group boundary and checks that the group ended exactly on a file boundary.
        public void EndGroup(int expectedIndex)
        {
            if (left != 0 || output != null) throw PayloadInfo.Damaged();
            while (index < expectedIndex)
            {
                if (info.Files[index].Length != 0) throw PayloadInfo.Damaged();
                StartFile();
                Close();
            }
            if (index != expectedIndex) throw PayloadInfo.Damaged();
        }

        public void DisposeOutput() { if (output != null) { output.Dispose(); output = null; } }
    }

    // Unpacks the files inside the setup exe into a private folder under %TEMP%. Runs on a worker thread.
    class Unpacker
    {
        public PayloadInfo Info;
        public string Root;
        public volatile bool Cancel, Finished, Cancelled;
        public volatile string Error;
        public int Code;
        public long Done;
        FileStream lockFile;

        public Unpacker(PayloadInfo info) { Info = info; }

        public long Total { get { return Info.Total; } }

        // Removes folders left behind by a Setup that was stopped hard (power cut, Task Manager). A folder whose lock is
        // still held belongs to a running Setup and is left alone.
        public static void SweepStale()
        {
            try
            {
                foreach (string d in Directory.GetDirectories(Path.GetTempPath(), "PrismSetup-*"))
                {
                    try
                    {
                        string l = Path.Combine(d, "setup.lock");
                        if (File.Exists(l)) File.Delete(l);
                        DeleteFolder(d);
                        Log.Write("Removed old unpack folder " + d);
                    }
                    catch (Exception ex) { Log.Write("Left unpack folder " + d + ": " + ex.Message); }
                }
            }
            catch (Exception ex) { Log.Write("Sweep failed: " + ex.Message); }
        }

        // Creates the private folder and checks free space. Throws SetupException with a plain message.
        public void Prepare(Options o)
        {
            SweepStale();
            string temp = Path.GetTempPath();
            foreach (PackedFile f in Info.Files) PayloadInfo.SafeTarget(temp, f.Relative);
            long need = Info.Total + 256L * 1024 * 1024;
            try
            {
                DriveInfo drive = new DriveInfo(Path.GetPathRoot(Path.GetFullPath(temp)));
                string installRoot = null;
                try
                {
                    string target = o.Dir ?? (o.User ? Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData) : Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles));
                    installRoot = Path.GetPathRoot(Path.GetFullPath(target));
                }
                catch (Exception) { }
                // Unpacked files and the installed copy sit on the same drive for a while.
                if (installRoot != null && string.Equals(installRoot.TrimEnd('\\'), drive.Name.TrimEnd('\\'), StringComparison.OrdinalIgnoreCase))
                    need += Info.Total + 512L * 1024 * 1024;
                if (drive.IsReady && drive.AvailableFreeSpace < need)
                    throw new SetupException("There isn't enough free space on drive " + drive.Name.TrimEnd('\\') + " to install Prism.\n\nSetup needs about " + Env.FormatSize(need) + " free while it installs (its unpacked files are removed again when it finishes). Free up some space and run Setup again.", Exit.NoSpace);
                Log.Write("Unpack space ok: need " + need + ", free " + drive.AvailableFreeSpace);
            }
            catch (ArgumentException) { }
            Root = Path.Combine(temp, "PrismSetup-" + Guid.NewGuid().ToString("N").Substring(0, 12));
            Directory.CreateDirectory(Root);
            lockFile = new FileStream(Path.Combine(Root, "setup.lock"), FileMode.Create, FileAccess.ReadWrite, FileShare.None, 1, FileOptions.DeleteOnClose);
            Log.Write("Unpacking " + Info.Files.Count + " files (" + Info.Total + " bytes) to " + Root);
        }

        public void Run()
        {
            try { Extract(Info, Root, this); Log.Write("Unpacked " + Info.Files.Count + " files"); }
            catch (CancelledException) { Cancelled = true; Code = Exit.Cancelled; Log.Write("Unpacking cancelled"); }
            catch (SetupException ex) { Fail(ex.Message, ex.Code, ex); }
            catch (PayloadException ex) { Fail(ex.Message, Exit.PayloadMissing, ex); }
            catch (IOException ex)
            {
                int win32 = ex.HResult & 0xFFFF;
                if (win32 == 112 || win32 == 39) Fail("The drive ran out of free space while Setup was unpacking Prism. Free up some space and run Setup again.", Exit.NoSpace, ex);
                else Fail("Setup couldn't unpack Prism: " + ex.Message + "\n\nRun Setup again. If it happens again, download Prism-Setup again.", Exit.Failed, ex);
            }
            catch (UnauthorizedAccessException ex) { Fail("Setup isn't allowed to write to its temporary folder (" + Root + "). Run Setup again.", Exit.Failed, ex); }
            catch (OutOfMemoryException ex) { Fail("This PC doesn't have enough free memory to unpack Prism Setup. Close other programs and run Setup again.", Exit.Failed, ex); }
            catch (Exception ex) { Fail("Something unexpected went wrong while unpacking: " + ex.Message, Exit.Failed, ex); }
            finally { Finished = true; }
        }

        void Fail(string message, int code, Exception ex)
        {
            Log.Write("UNPACK ERROR " + ex);
            Error = message;
            Code = code;
        }

        // Unpacks every file (root = null: decode and check only, nothing is written).
        public static void Extract(PayloadInfo info, string root, Unpacker owner)
        {
            FileSplitter files = new FileSplitter(info, root, owner);
            int firstStored = info.Files.FindIndex(delegate (PackedFile f) { return f.Stored; });
            if (firstStored < 0) firstStored = info.Files.Count;
            try
            {
                using (FileStream input = new FileStream(info.Exe, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete, 1 << 16, FileOptions.SequentialScan))
                {
                    input.Seek(info.DataStart, SeekOrigin.Begin);
                    if (info.XzLength > 0)
                    {
                        RegionReader reader = new RegionReader(input, info.XzLength);
                        XzDecoder xz = new XzDecoder(reader, files);
                        if (owner != null) xz.Cancelled = delegate { return owner.Cancel; };
                        xz.Run();
                        if (xz.Output != info.PackedTotal) throw PayloadInfo.Damaged();
                        input.Seek(info.DataStart + info.XzLength, SeekOrigin.Begin);
                    }
                    files.EndGroup(firstStored);
                    PayloadInfo.CopyBytes(input, null, info.StoredTotal, delegate (byte[] b, int n) { files.Write(b, 0, n); });
                    files.EndGroup(info.Files.Count);
                }
            }
            finally { files.DisposeOutput(); }
        }

        // Deletes the private folder. Safe to call more than once.
        public void CleanUp()
        {
            try { if (lockFile != null) { lockFile.Dispose(); lockFile = null; } } catch (Exception) { }
            if (Root == null || !Directory.Exists(Root)) return;
            try { DeleteFolder(Root); Log.Write("Removed unpack folder " + Root); }
            catch (Exception ex) { Log.Write("Could not remove unpack folder " + Root + ": " + ex.Message); }
        }

        static void DeleteFolder(string dir)
        {
            for (int attempt = 0; ; attempt++)
            {
                try
                {
                    foreach (string f in Directory.GetFiles(dir, "*", SearchOption.AllDirectories)) { try { File.SetAttributes(f, FileAttributes.Normal); } catch (Exception) { } }
                    Directory.Delete(dir, true);
                    return;
                }
                catch (DirectoryNotFoundException) { return; }
                catch (IOException) { if (attempt >= 10) throw; Thread.Sleep(500); }
                catch (UnauthorizedAccessException) { if (attempt >= 10) throw; Thread.Sleep(500); }
            }
        }
    }
}
