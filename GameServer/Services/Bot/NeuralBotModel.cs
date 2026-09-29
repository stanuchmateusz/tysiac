using System.Text.Json;

namespace GameServer.Services.Bot;

/// <summary>Dense MLP exported by ml/train.py (JSON weights, row-major [out, in]).</summary>
public sealed class NeuralBotModel
{
    private const string ExpectedFormat = "tysiac-mlp";

    private readonly Layer[] _layers;

    public string Description { get; }

    private NeuralBotModel(Layer[] layers, string description)
    {
        _layers = layers;
        Description = description;
    }

    public static NeuralBotModel Load(string path)
    {
        using var stream = File.OpenRead(path);
        using var doc = JsonDocument.Parse(stream);
        return FromJson(doc.RootElement, Path.GetFileName(path));
    }

    public static NeuralBotModel FromJson(JsonElement root, string name)
    {
        var format = root.GetProperty("format").GetString();
        if (format != ExpectedFormat)
            throw new InvalidDataException($"Unsupported model format '{format}'");

        var featureVersion = root.GetProperty("featureVersion").GetInt32();
        if (featureVersion != BotEncoding.FeatureVersion)
            throw new InvalidDataException(
                $"Model feature version {featureVersion} does not match server version {BotEncoding.FeatureVersion}");

        var layers = root.GetProperty("layers").EnumerateArray().Select(Layer.FromJson).ToArray();
        if (layers.Length == 0 || layers[0].Cols != BotEncoding.FeatureSize || layers[^1].Rows != BotEncoding.ActionSize)
            throw new InvalidDataException("Model input/output size does not match BotEncoding");
        for (var i = 1; i < layers.Length; i++)
        {
            if (layers[i].Cols != layers[i - 1].Rows)
                throw new InvalidDataException($"Layer {i} input size does not match previous layer");
        }

        var createdAt = root.TryGetProperty("createdAt", out var c) ? c.GetString() : null;
        return new NeuralBotModel(layers, $"{name} (created {createdAt ?? "unknown"})");
    }

    public float[] Forward(float[] input)
    {
        var x = input;
        foreach (var layer in _layers)
            x = layer.Apply(x);
        return x;
    }

    private sealed class Layer
    {
        public int Rows { get; private init; }
        public int Cols { get; private init; }
        private float[] Weights { get; init; } = [];
        private float[] Bias { get; init; } = [];
        private bool Relu { get; init; }

        public static Layer FromJson(JsonElement e)
        {
            var layer = new Layer
            {
                Rows = e.GetProperty("rows").GetInt32(),
                Cols = e.GetProperty("cols").GetInt32(),
                Weights = e.GetProperty("weights").EnumerateArray().Select(v => v.GetSingle()).ToArray(),
                Bias = e.GetProperty("bias").EnumerateArray().Select(v => v.GetSingle()).ToArray(),
                Relu = e.GetProperty("activation").GetString() == "relu"
            };
            if (layer.Weights.Length != layer.Rows * layer.Cols || layer.Bias.Length != layer.Rows)
                throw new InvalidDataException("Layer weight/bias size mismatch");
            return layer;
        }

        public float[] Apply(float[] x)
        {
            var y = new float[Rows];
            for (var r = 0; r < Rows; r++)
            {
                var sum = Bias[r];
                var row = r * Cols;
                for (var c = 0; c < Cols; c++)
                    sum += Weights[row + c] * x[c];
                y[r] = Relu && sum < 0 ? 0 : sum;
            }
            return y;
        }
    }
}
