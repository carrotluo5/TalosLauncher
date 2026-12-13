using System.Collections.Generic;

namespace TalosLauncher.Core.Models;

public sealed record PayloadUpdateBatchDto(
    IReadOnlyList<ServerPayloadInfoDto> Profiles,
    IReadOnlyList<PayloadProgressEvent> Results);
