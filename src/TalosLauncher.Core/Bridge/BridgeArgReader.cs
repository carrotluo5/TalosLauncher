using System.Collections.Generic;
using System.Text.Json;
using KitArgReader = LauncherKit.Core.Bridge.BridgeArgReader;

namespace TalosLauncher.Core.Bridge
{
    public static class BridgeArgReader
    {
        public static string RequireString(JsonElement? el, string key) =>
            KitArgReader.RequireString(el, key);

        public static string GetString(JsonElement? el, string key) =>
            KitArgReader.GetString(el, key);

        public static bool? GetBool(JsonElement? el, string key) =>
            KitArgReader.GetBool(el, key);

        public static int? GetInt(JsonElement? el, string key) =>
            KitArgReader.GetInt(el, key);

        public static List<string> GetStringList(JsonElement? el, string key) =>
            KitArgReader.GetStringList(el, key);
    }
}
