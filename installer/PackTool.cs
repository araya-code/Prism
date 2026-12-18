// PrismPack: builds the single-file Prism Setup by appending a packed payload to Prism-Setup.exe.
// Usage: PrismPack.exe <Prism-Setup.exe> <payload folder (contains app\ and webview2\)> <output exe> [7z.exe]
// Build-time only (compiled by installer\build.ps1 with /main:PrismSetup.PackTool); never shipped. Needs 7-Zip to make the
// xz stream; Setup itself decodes it with its own code (Payload.cs).
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Text;

namespace PrismSetup
{
    static class PackTool
    {
        static int Main(string[] args)
        {
            string cat = null, xz = null, part = null;
            try
            {
                if (args.Length < 3) { Console.Error.WriteLine("Usage: PrismPack <setup exe> <payload folder> <output exe> [7z.exe]"); return 2; }
                string stub = Path.GetFullPath(args[0]), source = Path.GetFullPath(args[1]).TrimEnd('\\'), output = Path.GetFullPath(args[2]);
                string sevenZip = args.Length > 3 ? args[3] : @"C:\Program Files\7-Zip\7z.exe";
                if (!File.Exists(sevenZip)) throw new FileNotFoundException("7-Zip is needed to build the single-file setup: " + sevenZip);
                if (PayloadInfo.Find(stub) != null) throw new ArgumentException("The setup exe already carries a payload: " + stub);
                if (!File.Exists(Path.Combine(source, "app", "prism.exe")) || !File.Exists(Path.Combine(source, "app", "prism-engines", "ffmpeg.exe")))
                    throw new ArgumentException("Not a Prism payload folder: " + source);
                Stopwatch clock = Stopwatch.StartNew();

                // Packed group first (similar file types next to each other pack better), then the stored group: the
                // WebView2 installer is already compressed, so it is kept as is (smaller and faster to unpack).
                List<string> all = new List<string>(Directory.GetFiles(source, "*", SearchOption.AllDirectories));
                Predicate<string> isStored = delegate (string f) { return f.Substring(source.Length + 1).StartsWith("webview2\\", StringComparison.OrdinalIgnoreCase); };
                all.Sort(delegate (string a, string b)
                {
                    int sa = isStored(a) ? 1 : 0, sb = isStored(b) ? 1 : 0;
                    if (sa != sb) return sa - sb;
                    int e = string.Compare(Path.GetExtension(a), Path.GetExtension(b), StringComparison.OrdinalIgnoreCase);
                    return e != 0 ? e : string.Compare(a, b, StringComparison.OrdinalIgnoreCase);
                });

                cat = output + ".cat";
                xz = output + ".xz";
                part = output + ".part";
                Directory.CreateDirectory(Path.GetDirectoryName(output));
                foreach (string t in new string[] { cat, xz, part }) if (File.Exists(t)) File.Delete(t);

                List<PackedFile> files = new List<PackedFile>();
                long packedTotal = 0, storedTotal = 0;
                using (FileStream catStream = new FileStream(cat, FileMode.CreateNew, FileAccess.Write, FileShare.None, 1 << 20))
                    foreach (string f in all)
                    {
                        PackedFile p = new PackedFile();
                        p.Relative = f.Substring(source.Length + 1);
                        PayloadInfo.SafeTarget(@"C:\check", p.Relative);
                        FileInfo info = new FileInfo(f);
                        p.Ticks = info.LastWriteTimeUtc.Ticks;
                        p.Stored = isStored(f);
                        uint crc = 0xFFFFFFFFu;
                        long length = 0;
                        using (FileStream input = new FileStream(f, FileMode.Open, FileAccess.Read, FileShare.Read, 1 << 20, FileOptions.SequentialScan))
                            PayloadInfo.CopyBytes(input, p.Stored ? null : catStream, input.Length, delegate (byte[] b, int n) { crc = Crc32.Update(crc, b, 0, n); length += n; });
                        p.Length = length;
                        p.Crc = crc ^ 0xFFFFFFFFu;
                        if (p.Stored) storedTotal += length; else packedTotal += length;
                        files.Add(p);
                    }

                long xzLength = 0;
                if (packedTotal > 0)
                {
                    // Solid LZMA2, 64 MB dictionary, one thread (one block: best ratio).
                    ProcessStartInfo psi = new ProcessStartInfo(sevenZip, "a -txz -mx9 -mmt=1 -bso0 -bsp0 -y \"" + xz + "\" \"" + cat + "\"");
                    psi.UseShellExecute = false;
                    psi.CreateNoWindow = true;
                    using (Process p = Process.Start(psi))
                    {
                        p.WaitForExit();
                        if (p.ExitCode != 0) throw new IOException("7-Zip failed (exit " + p.ExitCode + ").");
                    }
                    xzLength = new FileInfo(xz).Length;
                }
                Console.WriteLine("  packed group {0:N0} -> {1:N0} bytes (xz), stored group {2:N0} bytes", packedTotal, xzLength, storedTotal);

                byte[] index;
                using (MemoryStream ms = new MemoryStream())
                using (BinaryWriter w = new BinaryWriter(ms, Encoding.UTF8))
                {
                    w.Write(PayloadInfo.Format);
                    w.Write(files.Count);
                    foreach (PackedFile f in files) { w.Write(f.Relative); w.Write(f.Length); w.Write(f.Ticks); w.Write(f.Crc); w.Write((byte)(f.Stored ? 1 : 0)); }
                    w.Write(xzLength);
                    w.Flush();
                    index = ms.ToArray();
                }

                File.Copy(stub, part, true);
                using (FileStream o = new FileStream(part, FileMode.Append, FileAccess.Write))
                {
                    long offset = o.Position;
                    byte[] head = Encoding.ASCII.GetBytes(PayloadInfo.Head);
                    o.Write(head, 0, head.Length);
                    o.Write(BitConverter.GetBytes(index.Length), 0, 4);
                    o.Write(index, 0, index.Length);
                    if (xzLength > 0)
                        using (FileStream x = File.OpenRead(xz)) PayloadInfo.CopyBytes(x, o, xzLength, null);
                    foreach (string f in all)
                        if (isStored(f))
                            using (FileStream s = new FileStream(f, FileMode.Open, FileAccess.Read, FileShare.Read)) PayloadInfo.CopyBytes(s, o, s.Length, null);
                    long length = o.Position - offset;
                    o.Write(BitConverter.GetBytes(offset), 0, 8);
                    o.Write(BitConverter.GetBytes(length), 0, 8);
                    byte[] tail = Encoding.ASCII.GetBytes(PayloadInfo.Tail);
                    o.Write(tail, 0, tail.Length);
                }

                // Decode it back the way Setup will (every file's CRC-32 checked) before calling it done.
                Stopwatch decode = Stopwatch.StartNew();
                PayloadInfo check = PayloadInfo.Find(part);
                if (check == null || check.Files.Count != files.Count || check.Total != packedTotal + storedTotal) throw new IOException("Read-back of the packed setup failed.");
                Unpacker.Extract(check, null, null);
                Console.WriteLine("  verified: decoded {0} files and checked every CRC-32 in {1:N1} s", check.Files.Count, decode.Elapsed.TotalSeconds);
                if (File.Exists(output)) File.Delete(output);
                File.Move(part, output);
                Console.WriteLine("Packed {0} files, {1:N0} bytes -> {2:N0} bytes exe in {3:N1} s", files.Count, packedTotal + storedTotal, new FileInfo(output).Length, clock.Elapsed.TotalSeconds);
                return 0;
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine("PrismPack failed: " + ex);
                return 1;
            }
            finally
            {
                foreach (string t in new string[] { cat, xz, part }) try { if (t != null && File.Exists(t)) File.Delete(t); } catch (Exception) { }
            }
        }
    }
}
