using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Threading;
using XelLauncher.Helpers;

namespace TalosLauncher.Core.Services
{
    public sealed partial class AppUpdateService
    {
        private const string WorkerArgument = "--talos-apply-update";
        private const string UpdateMutex = @"Local\TalosLauncher.AppUpdate";
        private const string LauncherMutex = @"Local\TalosLauncher.SingleInstance";
        private const string ReadyEventPrefix = @"Local\TalosLauncher.UpdateReady.";
        private const string StagePrefix = ".talos-update-";
        private const string WorkerDirectory = "worker";
        private const string CompletedMarker = "completed";

        public static bool IsUpdating
        {
            get
            {
                try
                {
                    if (!Mutex.TryOpenExisting(UpdateMutex, out var mutex)) return false;
                    mutex.Dispose();
                    return true;
                }
                catch (UnauthorizedAccessException)
                {
                    return true;
                }
            }
        }

        public void StartPreparedUpdate()
        {
            if (!_preparation.Wait(0))
                throw new InvalidOperationException("更新包正在准备，请稍候。");
            try
            {
                var update = _prepared ?? throw new InvalidOperationException("请先下载并校验更新包。");
                if (IsUpdating)
                    throw new InvalidOperationException("已有启动器更新正在安装。");
                EnsureUnlinked(update.Directory);
                var worker = Path.Combine(update.Directory, WorkerDirectory);
                var installation = GetInstallationDirectory();
                try
                {
                    CopyWorkerFiles(installation, worker);

                    using var ready = new EventWaitHandle(false, EventResetMode.ManualReset, ReadyEventPrefix + update.Id, out var createdNew);
                    if (!createdNew)
                        throw new InvalidOperationException("无法建立独立的更新进程信号。");
                    var start = new ProcessStartInfo
                    {
                        FileName = Path.Combine(worker, LauncherFileName),
                        WorkingDirectory = worker,
                        UseShellExecute = false,
                        CreateNoWindow = true
                    };
                    start.ArgumentList.Add(WorkerArgument);
                    start.ArgumentList.Add(Environment.ProcessId.ToString(System.Globalization.CultureInfo.InvariantCulture));
                    start.ArgumentList.Add(update.Id);
                    start.ArgumentList.Add(Convert.ToHexString(update.Hash));
                    start.ArgumentList.Add(update.Info.LatestVersion);
                    using var process = Process.Start(start) ?? throw new InvalidOperationException("无法启动更新进程。");
                    var timer = Stopwatch.StartNew();
                    while (!ready.WaitOne(100))
                    {
                        if (process.HasExited)
                            throw new InvalidOperationException("更新进程未能完成启动。");
                        if (timer.Elapsed >= TimeSpan.FromSeconds(8))
                        {
                            try { process.Kill(); }
                            catch (InvalidOperationException) { }
                            throw new TimeoutException("更新进程启动超时，当前版本仍可继续使用。");
                        }
                    }
                    _prepared = null;
                }
                catch (Exception ex)
                {
                    WriteUpdateLog(installation, $"无法启动 {update.Info.LatestVersion} 的更新进程。", ex);
                    ClearPrepared();
                    throw;
                }
            }
            finally
            {
                _preparation.Release();
            }
        }

        public static bool TryRunWorker(string[] args, Action<string> reportFailure = null)
        {
            if (args.Length == 0 || !string.Equals(args[0], WorkerArgument, StringComparison.Ordinal))
                return false;
            if (args.Length != 5 || !int.TryParse(args[1], out var parentPid) || parentPid <= 0 ||
                !Guid.TryParseExact(args[2], "N", out var stageId) || args[3].Length != 64 ||
                ParseVersion(args[4]) is not Version expectedVersion)
                return true;

            string installation = null;
            string stage = null;
            var shouldRestart = false;
            var completed = false;
            var authenticated = false;
            Exception failure = null;
            try
            {
                var worker = Path.TrimEndingDirectorySeparator(Path.GetFullPath(AppContext.BaseDirectory));
                stage = Path.GetDirectoryName(worker);
                installation = Path.GetDirectoryName(stage);
                if (Path.GetFileName(worker) != WorkerDirectory ||
                    Path.GetFileName(stage) != StagePrefix + stageId.ToString("N") ||
                    !string.Equals(Environment.ProcessPath, Path.Combine(worker, LauncherFileName), StringComparison.OrdinalIgnoreCase))
                    return true;
                EnsureUnlinked(worker);
                var package = Path.Combine(stage, PackageFileName);
                EnsureUnlinked(package);
                var checksum = Convert.FromHexString(args[3]);
                if (!File.Exists(package)) return true;

                using var ready = EventWaitHandle.OpenExisting(ReadyEventPrefix + stageId.ToString("N"));
                using var parent = Process.GetProcessById(parentPid);
                if (!string.Equals(parent.MainModule?.FileName, Path.Combine(installation, LauncherFileName), StringComparison.OrdinalIgnoreCase))
                    return true;
                using var launcherGuard = Mutex.OpenExisting(LauncherMutex);
                using var updateGuard = new Mutex(false, UpdateMutex, out var createdNew);
                if (!createdNew) return true;

                authenticated = true;
                WriteUpdateLog(installation, $"开始安装 {expectedVersion}，等待启动器退出。");
                ready.Set();
                if (!parent.WaitForExit((int)TimeSpan.FromMinutes(2).TotalMilliseconds))
                    throw new TimeoutException("启动器未及时关闭，更新已取消。");
                shouldRestart = true;

                var source = Path.Combine(stage, "package");
                var backup = Path.Combine(stage, "backup");
                ExtractVerifiedPackage(package, source, checksum);
                ValidateExtractedVersion(source, expectedVersion);
                var retired = ReplaceInstalledFiles(installation, source, backup);
                completed = true;
                WriteUpdateLog(installation, $"已安装 {expectedVersion} 的程序文件，退役 {retired} 个已验证的旧文件。");
            }
            catch (UpdateRollbackException ex)
            {
                shouldRestart = false;
                failure = ex;
            }
            catch (Exception ex)
            {
                failure = ex;
            }

            if (failure != null && authenticated)
            {
                var status = failure is UpdateRollbackException ? "文件还原失败，已保留备份。" :
                    shouldRestart ? "已保留或还原旧版本。" : "未替换已安装文件。";
                WriteUpdateLog(installation, $"安装 {expectedVersion} 失败。{status}", failure);
            }
            if (completed || shouldRestart)
                MarkStageComplete(stage, installation);
            if (shouldRestart)
            {
                try
                {
                    using var restarted = Process.Start(new ProcessStartInfo
                    {
                        FileName = Path.Combine(installation, LauncherFileName),
                        WorkingDirectory = installation,
                        UseShellExecute = true
                    }) ?? throw new InvalidOperationException("无法重新启动 TalosLauncher。");
                    WriteUpdateLog(installation, "已请求重新启动 TalosLauncher。");
                }
                catch (Exception ex)
                {
                    WriteUpdateLog(installation, "无法重新启动 TalosLauncher。", ex);
                    failure ??= ex;
                }
            }
            if (failure != null)
            {
                if (!authenticated)
                    LogHelper.LogError(failure, "ApplyAppUpdate");
                reportFailure?.Invoke(failure.Message);
            }
            return true;
        }

        private static (string Id, string Directory) CreateStage()
        {
            var id = Guid.NewGuid().ToString("N");
            var path = Path.Combine(GetInstallationDirectory(), StagePrefix + id);
            try
            {
                Directory.CreateDirectory(path);
                EnsureUnlinked(path);
            }
            catch (UnauthorizedAccessException ex)
            {
                throw new InvalidOperationException("当前安装目录不可写，请使用有权限的账号运行启动器后重试。", ex);
            }
            return (id, path);
        }

        private static string GetInstallationDirectory()
        {
            var installation = Path.TrimEndingDirectorySeparator(Path.GetFullPath(AppContext.BaseDirectory));
            if (!string.Equals(Environment.ProcessPath, Path.Combine(installation, LauncherFileName), StringComparison.OrdinalIgnoreCase))
                throw new InvalidOperationException("请从已安装的 TalosLauncher.exe 运行更新。");
            EnsureUnlinked(installation);
            return installation;
        }

        private static void CopyWorkerFiles(string installation, string worker)
        {
            EnsureUnlinked(worker);
            Directory.CreateDirectory(worker);
            var files = WorkerFiles.Concat(Directory.EnumerateFiles(installation, "*.dll").Select(Path.GetFileName))
                .Distinct(StringComparer.OrdinalIgnoreCase);
            foreach (var name in files)
            {
                var original = Path.Combine(installation, name);
                EnsureUnlinked(original);
                File.Copy(original, Path.Combine(worker, name));
            }
        }

        private static void EnsureUnlinked(string path)
        {
            var parent = Path.GetDirectoryName(Path.TrimEndingDirectorySeparator(path));
            if (parent != null)
                EnsureUnlinked(parent);
            try
            {
                if (File.GetAttributes(path).HasFlag(FileAttributes.ReparsePoint))
                    throw new InvalidDataException($"更新路径使用了目录链接：{path}");
            }
            catch (Exception ex) when (ex is FileNotFoundException or DirectoryNotFoundException) { }
        }

        private static void MarkStageComplete(string stage, string installation)
        {
            try { File.WriteAllText(Path.Combine(stage, CompletedMarker), ""); }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
                WriteUpdateLog(installation, "无法记录更新暂存目录的完成状态。", ex);
            }
        }

        private static bool TryDeleteStage(string stage)
        {
            try
            {
                EnsureUnlinked(stage);
                Directory.Delete(stage, recursive: true);
                return true;
            }
            catch (DirectoryNotFoundException) { return true; }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { return false; }
        }
    }
}
