using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Reflection;
using System.Security.Cryptography;
using System.Text.RegularExpressions;

namespace TalosLauncher.Core.Services
{
    public sealed partial class AppUpdateService
    {
        private const long ExpandedSizeLimit = 1024L * 1024 * 1024;
        private const int ArchiveEntryLimit = 4096;
        private const string LauncherFileName = "TalosLauncher.exe";
        private const string PackageFileName = "update.zip";
        private static readonly string[] WorkerFiles =
        [
            LauncherFileName, "TalosLauncher.dll", "TalosLauncher.Core.dll",
            "TalosLauncher.deps.json", "TalosLauncher.runtimeconfig.json"
        ];

        internal static void ValidateArchive(Stream package)
        {
            using var archive = new ZipArchive(package, ZipArchiveMode.Read, leaveOpen: true);
            ReadArchiveFiles(archive);
        }

        private static Dictionary<string, ZipArchiveEntry> ReadArchiveFiles(ZipArchive archive)
        {
            if (archive.Entries.Count > ArchiveEntryLimit)
                throw new InvalidDataException("更新包包含过多文件。");

            var paths = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            var files = new Dictionary<string, ZipArchiveEntry>(StringComparer.OrdinalIgnoreCase);
            long expandedBytes = 0;
            foreach (var entry in archive.Entries)
            {
                var directory = entry.FullName.EndsWith('/');
                var path = directory ? entry.FullName[..^1] : entry.FullName;
                var segments = path.Split('/');
                if (path.Length > 240 || segments.Any(segment => !IsPortablePathSegment(segment)) ||
                    !IsPackagePath(segments, directory) ||
                    (entry.ExternalAttributes & (int)FileAttributes.ReparsePoint) != 0 ||
                    ((entry.ExternalAttributes >> 16) & 0xf000) == 0xa000 ||
                    !paths.Add(path))
                    throw new InvalidDataException($"更新包包含无效或重复的路径：{path}");

                if (directory)
                {
                    if (entry.Length != 0)
                        throw new InvalidDataException($"更新包的目录条目不为空：{path}");
                    continue;
                }
                if (entry.Length < 0 || entry.Length > ExpandedSizeLimit - expandedBytes)
                    throw new InvalidDataException("更新包解压后超过大小限制。");
                expandedBytes += entry.Length;
                files.Add(path, entry);
            }

            foreach (var path in paths)
            {
                var index = path.IndexOf('/');
                while (index >= 0)
                {
                    if (files.ContainsKey(path[..index]))
                        throw new InvalidDataException($"更新包的文件和目录路径冲突：{path}");
                    index = path.IndexOf('/', index + 1);
                }
            }
            foreach (var required in WorkerFiles.Append("wwwroot/index.html"))
            {
                if (!files.TryGetValue(required, out var entry) || entry.Length == 0)
                    throw new InvalidDataException($"更新包缺少必要文件：{required}");
            }
            return files;
        }

        private static bool IsPortablePathSegment(string segment)
        {
            if (segment.Length == 0 || segment.EndsWith(' ') || segment.EndsWith('.') ||
                segment.Any(c => c < 32 || c is '\\' or ':' or '<' or '>' or '"' or '|' or '?' or '*'))
                return false;
            var device = segment.Split('.', 2)[0].TrimEnd().ToUpperInvariant();
            return device is not ("CON" or "PRN" or "AUX" or "NUL" or "CONIN$" or "CONOUT$") &&
                   !(device.Length == 4 && (device.StartsWith("COM") || device.StartsWith("LPT")) &&
                     "123456789¹²³".Contains(device[3]));
        }

        private static bool IsPackagePath(string[] segments, bool directory)
        {
            var root = segments[0];
            if (segments.Length > 1 || directory)
            {
                if (root is "Lib" or "Resources" or "runtimes" or "wwwroot")
                    return true;
                if (!Regex.IsMatch(root, @"\A[a-z]{2,3}(?:-[a-zA-Z0-9]+)*\z"))
                    return false;
                return directory ? segments.Length == 1 :
                    segments.Length == 2 && segments[1].EndsWith(".resources.dll", StringComparison.OrdinalIgnoreCase);
            }
            return root is LauncherFileName or "createdump.exe" or "LICENSE" or "NOTICE" ||
                   root.EndsWith(".dll", StringComparison.OrdinalIgnoreCase) ||
                   root.EndsWith(".pdb", StringComparison.OrdinalIgnoreCase) ||
                   root.EndsWith(".xml", StringComparison.OrdinalIgnoreCase) ||
                   root.EndsWith(".deps.json", StringComparison.OrdinalIgnoreCase) ||
                   root.EndsWith(".runtimeconfig.json", StringComparison.OrdinalIgnoreCase);
        }

        private static void ExtractVerifiedPackage(string packagePath, string destination, byte[] expectedHash)
        {
            using var package = new FileStream(packagePath, FileMode.Open, FileAccess.Read, FileShare.Read);
            if (package.Length > PackageSizeLimit ||
                !CryptographicOperations.FixedTimeEquals(SHA256.HashData(package), expectedHash))
                throw new InvalidDataException("暂存更新包的 SHA-256 校验失败。");
            package.Position = 0;
            using var archive = new ZipArchive(package, ZipArchiveMode.Read);
            var files = ReadArchiveFiles(archive);
            Directory.CreateDirectory(destination);
            var buffer = new byte[81920];
            foreach (var (path, entry) in files)
            {
                var target = Path.Combine(destination, path.Replace('/', Path.DirectorySeparatorChar));
                Directory.CreateDirectory(Path.GetDirectoryName(target));
                using var output = new FileStream(target, FileMode.CreateNew);
                using var input = entry.Open();
                var remaining = entry.Length;
                int count;
                while ((count = input.Read(buffer)) > 0)
                {
                    if (count > remaining)
                        throw new InvalidDataException($"更新包文件尺寸无效：{path}");
                    output.Write(buffer, 0, count);
                    remaining -= count;
                }
                if (remaining != 0)
                    throw new InvalidDataException($"更新包文件不完整：{path}");
            }
        }

        private static void ValidateExtractedVersion(string directory, Version expectedVersion)
        {
            var version = AssemblyName.GetAssemblyName(Path.Combine(directory, "TalosLauncher.dll")).Version;
            if (version == null || version.Major != expectedVersion.Major ||
                version.Minor != expectedVersion.Minor || version.Build != expectedVersion.Build)
                throw new InvalidDataException($"更新包中的程序版本与 GitHub 发行版本 {expectedVersion} 不一致。");
        }

        internal static void ReplaceInstalledFiles(string installation, string source, string backup)
        {
            var moves = new List<UpdateMove>();
            foreach (var file in Directory.EnumerateFiles(source, "*", SearchOption.AllDirectories))
            {
                var relative = Path.GetRelativePath(source, file);
                // Swap the complete frontend so stale hashed bundles are removed.
                if (relative.StartsWith("wwwroot" + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))
                    continue;
                moves.Add(new UpdateMove(installation, source, backup, relative, isDirectory: false));
            }
            moves.Add(new UpdateMove(installation, source, backup, "wwwroot", isDirectory: true));

            foreach (var move in moves)
                move.CheckDestination();

            try
            {
                foreach (var move in moves)
                    move.Install();
            }
            catch (Exception updateError)
            {
                var rollbackErrors = new List<Exception>();
                foreach (var move in Enumerable.Reverse(moves))
                {
                    try { move.RollBack(); }
                    catch (Exception ex) { rollbackErrors.Add(ex); }
                }
                if (rollbackErrors.Count > 0)
                {
                    rollbackErrors.Insert(0, updateError);
                    throw new UpdateRollbackException(backup, rollbackErrors);
                }
                throw;
            }
        }

        private sealed class UpdateMove
        {
            private readonly string _target;
            private readonly string _replacement;
            private readonly string _original;
            private readonly bool _isDirectory;
            private bool _backedUp;
            private bool _installed;

            public UpdateMove(string root, string source, string backup, string relative, bool isDirectory)
            {
                _target = Path.Combine(root, relative);
                _replacement = Path.Combine(source, relative);
                _original = Path.Combine(backup, relative);
                _isDirectory = isDirectory;
            }

            public void CheckDestination()
            {
                EnsureUnlinked(_target);
                if ((_isDirectory && File.Exists(_target)) || (!_isDirectory && Directory.Exists(_target)))
                    throw new IOException($"更新目标路径的文件类型不匹配：{_target}");
            }

            public void Install()
            {
                CheckDestination();
                Directory.CreateDirectory(Path.GetDirectoryName(_target));
                if (_isDirectory ? Directory.Exists(_target) : File.Exists(_target))
                {
                    Directory.CreateDirectory(Path.GetDirectoryName(_original));
                    Move(_target, _original);
                    _backedUp = true;
                }
                Move(_replacement, _target);
                _installed = true;
            }

            public void RollBack()
            {
                if (_installed) Move(_target, _replacement);
                if (_backedUp) Move(_original, _target);
            }

            private void Move(string source, string destination)
            {
                if (_isDirectory) Directory.Move(source, destination);
                else File.Move(source, destination);
            }
        }

        private sealed class UpdateRollbackException : IOException
        {
            public UpdateRollbackException(string backupPath, List<Exception> errors)
                : base($"更新失败且无法完整还原，备份位于：{backupPath}", new AggregateException(errors))
            {
            }
        }
    }
}
