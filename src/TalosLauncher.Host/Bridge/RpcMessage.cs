using System.Text.Json;

namespace TalosLauncher.Host.Bridge
{
    public sealed class RpcRequest
    {
        public string Id { get; set; } = "";
        public string Method { get; set; } = "";
        public JsonElement? Params { get; set; }
    }

    public sealed class RpcResponse
    {
        public string Id { get; set; } = "";
        public bool Ok { get; set; }
        public object Data { get; set; }
        public string Error { get; set; }
        public string ErrorCode { get; set; }
        public object ErrorData { get; set; }
    }

    public sealed class RpcEvent
    {
        public string Event { get; set; } = "";
        public object Payload { get; set; }
    }
}
