using System;
using System.Text.Json;
using System.Threading.Tasks;
using TalosLauncher.Core.Models;

namespace TalosLauncher.Core.Bridge
{
    public sealed class BridgeExecutionContext
    {
        public static readonly JsonSerializerOptions DefaultJsonOptions = new()
        {
            PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
            PropertyNameCaseInsensitive = true
        };

        // Preserve arrival order for preference changes (especially rapid channel switches)
        // while keeping disk access off the dispatcher. Schedule only synchronous work here.
        private readonly TaskFactory _preferenceFiles = new(new ConcurrentExclusiveSchedulerPair().ExclusiveScheduler);
        private volatile string _selectedIconName = "";

        public BridgeExecutionContext(
            bool isElevated,
            Func<string, Task<string>> pickFolderAsync = null,
            Func<AppSettingsDto, Task> applySettingsToHostAsync = null)
        {
            IsElevated = isElevated;
            PickFolderAsync = pickFolderAsync ?? (_ => Task.FromResult<string>(null));
            ApplySettingsToHostAsync = applySettingsToHostAsync;
        }

        public JsonSerializerOptions JsonOptions => DefaultJsonOptions;
        public bool IsElevated { get; }
        public Func<string, Task<string>> PickFolderAsync { get; }
        public Func<AppSettingsDto, Task> ApplySettingsToHostAsync { get; }

        public string SelectedIconName
        {
            get => _selectedIconName;
            set => _selectedIconName = value ?? "";
        }

        public Task<T> RunPreferenceAsync<T>(Func<T> action) => _preferenceFiles.StartNew(action);
        public Task RunPreferenceAsync(Action action) => _preferenceFiles.StartNew(action);
    }
}
