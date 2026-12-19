using System.Text.Json;
using System.Threading.Tasks;

namespace TalosLauncher.Core.Bridge
{
    public interface IBridgeMethodHandler
    {
        bool CanHandle(string method);
        Task<object> HandleAsync(string method, JsonElement? args, BridgeExecutionContext ctx);
    }
}
