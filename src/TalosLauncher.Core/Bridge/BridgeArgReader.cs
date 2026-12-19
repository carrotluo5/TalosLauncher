using System;
using System.Collections.Generic;
using System.Text.Json;

namespace TalosLauncher.Core.Bridge
{
    public static class BridgeArgReader
    {
        public static string RequireString(JsonElement? el, string key)
        {
            var value = GetString(el, key);
            if (string.IsNullOrWhiteSpace(value))
                throw new ArgumentException($"Missing required parameter: {key}");
            return value;
        }

        public static string GetString(JsonElement? el, string key)
        {
            if (el == null || el.Value.ValueKind != JsonValueKind.Object) return null;
            if (el.Value.TryGetProperty(key, out var prop) && prop.ValueKind == JsonValueKind.String)
                return prop.GetString();
            return null;
        }

        public static bool? GetBool(JsonElement? el, string key)
        {
            if (el == null || el.Value.ValueKind != JsonValueKind.Object) return null;
            if (el.Value.TryGetProperty(key, out var prop) &&
                (prop.ValueKind == JsonValueKind.True || prop.ValueKind == JsonValueKind.False))
                return prop.GetBoolean();
            return null;
        }

        public static int? GetInt(JsonElement? el, string key)
        {
            if (el == null || el.Value.ValueKind != JsonValueKind.Object) return null;
            if (el.Value.TryGetProperty(key, out var prop) && prop.ValueKind == JsonValueKind.Number &&
                prop.TryGetInt32(out var val))
                return val;
            return null;
        }

        public static List<string> GetStringList(JsonElement? el, string key)
        {
            var list = new List<string>();
            if (el == null || el.Value.ValueKind != JsonValueKind.Object) return list;
            if (el.Value.TryGetProperty(key, out var prop) && prop.ValueKind == JsonValueKind.Array)
            {
                foreach (var item in prop.EnumerateArray())
                {
                    if (item.ValueKind == JsonValueKind.String)
                    {
                        var val = item.GetString();
                        if (!string.IsNullOrWhiteSpace(val)) list.Add(val);
                    }
                }
            }
            return list;
        }
    }
}
