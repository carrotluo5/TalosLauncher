using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using System.Threading.Tasks;
using TalosLauncher.Core.Services;
using XelLauncher.Helpers;

namespace TalosLauncher.Core.Bridge
{
    public sealed class BridgeRpcProcessor
    {
        private readonly BridgeExecutionContext _context;
        private readonly IReadOnlyList<IBridgeMethodHandler> _handlers;

        public BridgeRpcProcessor(
            BridgeExecutionContext context,
            IEnumerable<IBridgeMethodHandler> handlers)
        {
            _context = context ?? throw new ArgumentNullException(nameof(context));
            _handlers = handlers?.ToList() ?? throw new ArgumentNullException(nameof(handlers));
        }

        public async Task<RpcResponse> ProcessJsonAsync(string rawJson)
        {
            var (response, _) = await ProcessRequestAsync(rawJson).ConfigureAwait(false);
            return response;
        }

        public async Task<(RpcResponse Response, string Method)> ProcessRequestAsync(string rawJson)
        {
            RpcRequest req = null;
            try
            {
                req = JsonSerializer.Deserialize<RpcRequest>(rawJson, _context.JsonOptions);
                if (req == null || string.IsNullOrWhiteSpace(req.Method))
                    return (null, null);

                var handler = _handlers.FirstOrDefault(h => h.CanHandle(req.Method));
                if (handler == null)
                    throw new NotSupportedException($"Unknown RPC method: {req.Method}");

                var data = await handler.HandleAsync(req.Method, req.Params, _context).ConfigureAwait(false);
                return (new RpcResponse { Id = req.Id, Ok = true, Data = data }, req.Method);
            }
            catch (MissingServerPayloadException missing)
            {
                LogHelper.LogError(missing, $"RPC:{req?.Method ?? "unknown"}");
                if (req == null || string.IsNullOrEmpty(req.Id))
                    return (null, null);

                return (new RpcResponse
                {
                    Id = req.Id,
                    Ok = false,
                    Error = missing.Message,
                    ErrorCode = "MISSING_SERVER_PAYLOAD",
                    ErrorData = new
                    {
                        iconName = missing.IconName,
                        targetLabel = missing.TargetLabel,
                        baseChannelLabel = missing.BaseChannelLabel,
                        payloadDirectoryName = missing.PayloadDirectoryName,
                        supportsOnlineUpdate = missing.SupportsOnlineUpdate
                    }
                }, null);
            }
            catch (Exception ex)
            {
                LogHelper.LogError(ex, $"RPC:{req?.Method ?? "unknown"}");
                if (req == null || string.IsNullOrEmpty(req.Id))
                    return (null, null);

                return (new RpcResponse
                {
                    Id = req.Id,
                    Ok = false,
                    Error = ex.Message
                }, null);
            }
        }

        public string SerializeResponse(RpcResponse response) =>
            JsonSerializer.Serialize(response, _context.JsonOptions);

        public string SerializeEvent(string eventName, object payload) =>
            JsonSerializer.Serialize(new RpcEvent { Event = eventName, Payload = payload }, _context.JsonOptions);
    }
}
