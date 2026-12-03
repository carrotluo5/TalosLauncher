using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Security.Cryptography;
using System.Text.Json;

namespace TalosLauncher.Core.Services
{
    public sealed partial class AppUpdateService
    {
        private const string ReleaseManifestPath = "Resources/ReleaseManifest.json";
        private const int ManifestSizeLimit = 1024 * 1024;

        private static Dictionary<string, string> ReadArchiveManifest(Dictionary<string, ZipArchiveEntry> files)
        {
            if (!files.TryGetValue(ReleaseManifestPath, out var entry))
                return null; // Older releases did not carry an ownership manifest.

            using var stream = entry.Open();
            var manifest = ReadManifest(stream, entry.Length);
            if (manifest.Count != files.Count - 1 || manifest.Keys.Any(path => !files.ContainsKey(path)))
                throw new InvalidDataException("更新包内容与发行文件清单不一致。");
            return manifest;
        }

        private static Dictionary<string, string> ReadManifest(Stream stream, long length)
        {
            if (length <= 0 || length > ManifestSizeLimit)
                throw new InvalidDataException("发行文件清单大小无效。");

            var bytes = new byte[(int)length];
            stream.ReadExactly(bytes);
            if (stream.ReadByte() != -1)
                throw new InvalidDataException("发行文件清单大小不一致。");
            using var document = JsonDocument.Parse(bytes);
            var root = document.RootElement;
            if (root.ValueKind != JsonValueKind.Object ||
                !root.TryGetProperty("schemaVersion", out var version) || version.ValueKind != JsonValueKind.Number ||
                !version.TryGetInt32(out var schemaVersion) || schemaVersion != 1 ||
                !root.TryGetProperty("files", out var files) || files.ValueKind != JsonValueKind.Array ||
                files.GetArrayLength() is 0 or > ArchiveEntryLimit)
                throw new InvalidDataException("发行文件清单格式无效。");

            var manifest = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            foreach (var item in files.EnumerateArray())
            {
                if (item.ValueKind != JsonValueKind.Object ||
                    !item.TryGetProperty("path", out var pathValue) || pathValue.ValueKind != JsonValueKind.String ||
                    !item.TryGetProperty("sha256", out var hashValue) || hashValue.ValueKind != JsonValueKind.String)
                    throw new InvalidDataException("发行文件清单包含无效的文件条目。");

                var path = pathValue.GetString();
                var hash = hashValue.GetString();
                if (path.Length > 240 || string.Equals(path, ReleaseManifestPath, StringComparison.OrdinalIgnoreCase) ||
                    !IsAllowedArchivePath(path, directory: false) ||
                    hash.Length != 64 || !hash.All(Uri.IsHexDigit) ||
                    !manifest.TryAdd(path, hash.ToUpperInvariant()))
                    throw new InvalidDataException($"发行文件清单包含无效或重复的文件条目：{path}");
            }
            return manifest;
        }

        private static Dictionary<string, string> ReadManifestFile(string root)
        {
            var path = Path.Combine(root, ReleaseManifestPath.Replace('/', Path.DirectorySeparatorChar));
            EnsureUnlinked(path);
            if (!File.Exists(path)) return null;

            using var stream = File.OpenRead(path);
            return ReadManifest(stream, stream.Length);
        }

        private static Dictionary<string, string> ReadInstalledManifest(string installation)
        {
            try
            {
                return ReadManifestFile(installation);
            }
            catch (Exception ex) when (ex is IOException or InvalidDataException or UnauthorizedAccessException or JsonException)
            {
                WriteUpdateLog(installation, "无法验证已安装的发行文件清单，跳过旧文件清理。", ex);
                return null;
            }
        }

        private static void VerifyManifestHash(string path, string expectedHash, byte[] actualHash)
        {
            if (!string.Equals(Convert.ToHexString(actualHash), expectedHash, StringComparison.Ordinal))
                throw new InvalidDataException($"更新包文件与发行清单的 SHA-256 不一致：{path}");
        }

        private static bool ChangeMatchingReleaseFile(string path, string expectedHash, Action change)
        {
            EnsureUnlinked(path);
            if (!File.Exists(path)) return false;

            using var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read | FileShare.Delete);
            if (!string.Equals(Convert.ToHexString(SHA256.HashData(stream)), expectedHash, StringComparison.Ordinal))
                return false;
            change();
            return true;
        }
    }
}
