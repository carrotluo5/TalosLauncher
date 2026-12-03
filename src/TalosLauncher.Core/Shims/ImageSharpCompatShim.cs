using System;
using System.IO;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using SkiaSharp;

namespace SixLabors.ImageSharp.Formats
{
    /// <summary>
    /// Minimal marker interface matching ImageSharp's encoder contract used by upstream helpers.
    /// </summary>
    public interface IImageEncoder
    {
    }
}

namespace SixLabors.ImageSharp.Formats.Png
{
    /// <summary>
    /// PNG encoder marker backed by SkiaSharp's PNG codec.
    /// </summary>
    public sealed class PngEncoder : SixLabors.ImageSharp.Formats.IImageEncoder
    {
    }
}

namespace SixLabors.ImageSharp.Formats.Webp
{
    /// <summary>
    /// WebP encoder configuration backed by SkiaSharp's WebP codec.
    /// </summary>
    public sealed class WebpEncoder : SixLabors.ImageSharp.Formats.IImageEncoder
    {
        public int Quality { get; set; } = 75;
    }
}

namespace SixLabors.ImageSharp.PixelFormats
{
    /// <summary>
    /// Tightly packed 32-bit RGBA pixel matching ImageSharp's Rgba32 layout.
    /// </summary>
    [StructLayout(LayoutKind.Sequential, Pack = 1)]
    public struct Rgba32
    {
        public byte R;
        public byte G;
        public byte B;
        public byte A;

        public Rgba32(byte r, byte g, byte b, byte a = 255)
        {
            R = r;
            G = g;
            B = b;
            A = a;
        }
    }
}

namespace SixLabors.ImageSharp
{
    using SixLabors.ImageSharp.Formats;
    using SixLabors.ImageSharp.Formats.Png;
    using SixLabors.ImageSharp.Formats.Webp;
    using SixLabors.ImageSharp.PixelFormats;

    /// <summary>
    /// Callback delegate for row-wise pixel access without boxing a ref struct accessor.
    /// </summary>
    public delegate void PixelAccessorAction<TPixel>(PixelAccessor<TPixel> pixelAccessor)
        where TPixel : unmanaged;

    /// <summary>
    /// Read/write row span accessor backed directly by an SKBitmap's pixel buffer.
    /// </summary>
    public readonly unsafe ref struct PixelAccessor<TPixel>
        where TPixel : unmanaged
    {
        private readonly byte* _basePtr;
        private readonly int _width;
        private readonly int _height;
        private readonly int _rowBytes;

        internal PixelAccessor(byte* basePtr, int width, int height, int rowBytes)
        {
            _basePtr = basePtr;
            _width = width;
            _height = height;
            _rowBytes = rowBytes;
        }

        public int Width => _width;

        public int Height => _height;

        public Span<TPixel> GetRowSpan(int rowIndex)
        {
            if ((uint)rowIndex >= (uint)_height)
            {
                throw new ArgumentOutOfRangeException(nameof(rowIndex));
            }

            return new Span<TPixel>(_basePtr + ((nint)rowIndex * _rowBytes), _width);
        }
    }

    /// <summary>
    /// Minimal MIT SkiaSharp-backed replacement for SixLabors.ImageSharp.Image.
    /// </summary>
    public class Image : IDisposable
    {
        protected readonly SKBitmap Bitmap;
        private bool _disposed;

        internal Image(SKBitmap bitmap)
        {
            Bitmap = bitmap ?? throw new ArgumentNullException(nameof(bitmap));
        }

        public int Width => Bitmap.Width;

        public int Height => Bitmap.Height;

        public static Image Load(string path)
        {
            return new Image(LoadNormalizedRgbaBitmap(path));
        }

        public static Image<TPixel> Load<TPixel>(string path)
            where TPixel : unmanaged
        {
            if (typeof(TPixel) != typeof(Rgba32))
            {
                throw new NotSupportedException(
                    $"ImageSharpCompatShim only supports Rgba32 pixel loading (got {typeof(TPixel).FullName}).");
            }

            return new Image<TPixel>(LoadNormalizedRgbaBitmap(path));
        }

        public void Save(Stream stream, IImageEncoder encoder)
        {
            ThrowIfDisposed();
            ArgumentNullException.ThrowIfNull(stream);
            ArgumentNullException.ThrowIfNull(encoder);

            var (format, quality) = encoder switch
            {
                PngEncoder => (SKEncodedImageFormat.Png, 100),
                WebpEncoder webp => (SKEncodedImageFormat.Webp, Math.Clamp(webp.Quality, 0, 100)),
                _ => throw new NotSupportedException($"Unsupported image encoder: {encoder.GetType().FullName}")
            };

            using var encoded = EncodeWithFallback(format, quality);
            encoded.SaveTo(stream);
        }

        public void Dispose()
        {
            if (_disposed)
            {
                return;
            }

            _disposed = true;
            Bitmap.Dispose();
            GC.SuppressFinalize(this);
        }

        protected void ThrowIfDisposed()
        {
            ObjectDisposedException.ThrowIf(_disposed, this);
        }

        private SKData EncodeWithFallback(SKEncodedImageFormat format, int quality)
        {
            var data = Bitmap.Encode(format, quality);
            if (data != null)
            {
                return data;
            }

            if (Bitmap.AlphaType == SKAlphaType.Unpremul)
            {
                var premulInfo = new SKImageInfo(Bitmap.Width, Bitmap.Height, Bitmap.ColorType, SKAlphaType.Premul);
                using var premulBitmap = new SKBitmap(premulInfo);
                using var srcPixmap = Bitmap.PeekPixels();
                if (srcPixmap != null &&
                    srcPixmap.ReadPixels(premulInfo, premulBitmap.GetPixels(), premulBitmap.RowBytes, 0, 0))
                {
                    data = premulBitmap.Encode(format, quality);
                    if (data != null)
                    {
                        return data;
                    }
                }
            }

            throw new InvalidOperationException($"SkiaSharp failed to encode image as {format}.");
        }

        private static SKBitmap LoadNormalizedRgbaBitmap(string path)
        {
            if (string.IsNullOrWhiteSpace(path))
            {
                throw new ArgumentException("Image path cannot be empty.", nameof(path));
            }

            if (!File.Exists(path))
            {
                throw new FileNotFoundException("Image file was not found.", path);
            }

            var decoded = SKBitmap.Decode(path);
            if (decoded == null || decoded.Width <= 0 || decoded.Height <= 0)
            {
                decoded?.Dispose();
                throw new InvalidDataException($"Failed to decode image file: {path}");
            }

            if (decoded.ColorType == SKColorType.Rgba8888 &&
                (decoded.AlphaType == SKAlphaType.Unpremul || decoded.AlphaType == SKAlphaType.Opaque))
            {
                return decoded;
            }

            var targetAlpha = decoded.AlphaType == SKAlphaType.Opaque
                ? SKAlphaType.Opaque
                : SKAlphaType.Unpremul;
            var targetInfo = new SKImageInfo(decoded.Width, decoded.Height, SKColorType.Rgba8888, targetAlpha);
            var rgba = new SKBitmap(targetInfo);

            try
            {
                using var srcPixmap = decoded.PeekPixels();
                if (srcPixmap == null ||
                    !srcPixmap.ReadPixels(targetInfo, rgba.GetPixels(), rgba.RowBytes, 0, 0))
                {
                    throw new InvalidOperationException($"Failed to normalize decoded pixels to Rgba8888 for '{path}'.");
                }

                return rgba;
            }
            catch
            {
                rgba.Dispose();
                throw;
            }
            finally
            {
                decoded.Dispose();
            }
        }
    }

    /// <summary>
    /// Generic pixel-typed image wrapper supporting deterministic row traversal.
    /// </summary>
    public sealed class Image<TPixel> : Image
        where TPixel : unmanaged
    {
        internal Image(SKBitmap bitmap)
            : base(bitmap)
        {
        }

        public unsafe void ProcessPixelRows(PixelAccessorAction<TPixel> processPixels)
        {
            ThrowIfDisposed();
            ArgumentNullException.ThrowIfNull(processPixels);

            if (Unsafe.SizeOf<TPixel>() * Width > Bitmap.RowBytes)
            {
                throw new InvalidOperationException("Bitmap row stride is smaller than expected pixel row width.");
            }

            var pixels = (byte*)Bitmap.GetPixels();
            if (pixels == null)
            {
                throw new InvalidOperationException("Bitmap pixel buffer is unavailable.");
            }

            processPixels(new PixelAccessor<TPixel>(pixels, Width, Height, Bitmap.RowBytes));
            GC.KeepAlive(this);
        }
    }
}
