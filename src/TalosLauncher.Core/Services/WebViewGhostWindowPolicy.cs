using KitGhostPolicy = LauncherKit.Core.WebView.WebViewGhostWindowPolicy;

namespace TalosLauncher.Core.Services
{
    public readonly record struct GhostWindowStyleDecision(
        bool ShouldUpdate,
        uint NewExStyle,
        bool TrackAsPatched);

    public static class WebViewGhostWindowPolicy
    {
        public const uint WsExTransparent = KitGhostPolicy.WsExTransparent;
        public const uint WsExToolWindow = KitGhostPolicy.WsExToolWindow;
        public const uint WsExLayered = KitGhostPolicy.WsExLayered;
        public const uint WsExNoActivate = KitGhostPolicy.WsExNoActivate;
        public const uint LwaAlpha = KitGhostPolicy.LwaAlpha;
        public const uint RequiredGhostExStyleMask = KitGhostPolicy.RequiredGhostExStyleMask;
        public const string TargetClassName = KitGhostPolicy.TargetClassName;

        public static bool IsTransparentGhostWindow(
            string className,
            bool isVisible,
            uint exStyle,
            bool hasLayeredAttributes,
            byte alpha,
            uint layeredFlags) =>
            KitGhostPolicy.IsTransparentGhostWindow(
                className,
                isVisible,
                exStyle,
                hasLayeredAttributes,
                alpha,
                layeredFlags);

        public static GhostWindowStyleDecision EvaluateExStyleUpdate(
            string className,
            bool isVisible,
            uint currentExStyle,
            bool hasLayeredAttributes,
            byte alpha,
            uint layeredFlags,
            bool previouslyPatchedByGuard)
        {
            var decision = KitGhostPolicy.EvaluateExStyleUpdate(
                className,
                isVisible,
                currentExStyle,
                hasLayeredAttributes,
                alpha,
                layeredFlags,
                previouslyPatchedByGuard);
            return new GhostWindowStyleDecision(decision.ShouldUpdate, decision.NewExStyle, decision.TrackAsPatched);
        }
    }
}
