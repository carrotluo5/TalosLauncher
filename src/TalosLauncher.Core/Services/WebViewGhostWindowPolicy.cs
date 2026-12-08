using System;

namespace TalosLauncher.Core.Services
{
    public readonly record struct GhostWindowStyleDecision(
        bool ShouldUpdate,
        uint NewExStyle,
        bool TrackAsPatched);

    public static class WebViewGhostWindowPolicy
    {
        public const uint WsExTransparent = 0x00000020u;
        public const uint WsExToolWindow = 0x00000080u;
        public const uint WsExLayered = 0x00080000u;
        public const uint WsExNoActivate = 0x08000000u;
        public const uint LwaAlpha = 0x00000002u;
        public const uint RequiredGhostExStyleMask = WsExLayered | WsExToolWindow | WsExNoActivate;
        public const string TargetClassName = "Chrome_WidgetWin_1";

        public static bool IsTransparentGhostWindow(
            string className,
            bool isVisible,
            uint exStyle,
            bool hasLayeredAttributes,
            byte alpha,
            uint layeredFlags)
        {
            if (!isVisible)
                return false;

            if (!string.Equals(className, TargetClassName, StringComparison.Ordinal))
                return false;

            if ((exStyle & RequiredGhostExStyleMask) != RequiredGhostExStyleMask)
                return false;

            if (!hasLayeredAttributes || (layeredFlags & LwaAlpha) == 0)
                return false;

            return alpha == 0;
        }

        public static GhostWindowStyleDecision EvaluateExStyleUpdate(
            string className,
            bool isVisible,
            uint currentExStyle,
            bool hasLayeredAttributes,
            byte alpha,
            uint layeredFlags,
            bool previouslyPatchedByGuard)
        {
            if (IsTransparentGhostWindow(
                className,
                isVisible,
                currentExStyle,
                hasLayeredAttributes,
                alpha,
                layeredFlags))
            {
                if ((currentExStyle & WsExTransparent) == 0)
                    return new GhostWindowStyleDecision(true, currentExStyle | WsExTransparent, true);

                return new GhostWindowStyleDecision(false, currentExStyle, previouslyPatchedByGuard);
            }

            if (previouslyPatchedByGuard &&
                isVisible &&
                (!hasLayeredAttributes || (layeredFlags & LwaAlpha) == 0 || alpha > 0))
            {
                if ((currentExStyle & WsExTransparent) != 0)
                    return new GhostWindowStyleDecision(true, currentExStyle & ~WsExTransparent, false);

                return new GhostWindowStyleDecision(false, currentExStyle, false);
            }

            return new GhostWindowStyleDecision(false, currentExStyle, previouslyPatchedByGuard);
        }
    }
}
