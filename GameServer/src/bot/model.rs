use std::path::Path;

use anyhow::{Context, ensure};
use serde::Deserialize;

use super::encoding::{ACTION_SIZE, FEATURE_SIZE, FEATURE_VERSION};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ModelFile {
    format: String,
    feature_version: i64,
    created_at: Option<String>,
    layers: Vec<LayerFile>,
}

#[derive(Deserialize)]
struct LayerFile {
    rows: usize,
    cols: usize,
    weights: Vec<f32>,
    bias: Vec<f32>,
    activation: Option<String>,
}

struct Layer {
    /// One run of `rows` weights per input. Most inputs are zero (one-hot features, clipped ReLU), and
    /// this layout skips a zero input whole while keeping the inner loop a plain vectorizable `y += w * x`.
    columns: Vec<f32>,
    bias: Vec<f32>,
    relu: bool,
}

impl Layer {
    fn apply(&self, input: &[f32]) -> Vec<f32> {
        let mut out = self.bias.clone();
        for (x, column) in input.iter().zip(self.columns.chunks_exact(self.bias.len())) {
            if *x != 0.0 {
                for (y, w) in out.iter_mut().zip(column) {
                    *y += w * x;
                }
            }
        }
        if self.relu {
            for y in &mut out {
                *y = y.max(0.0);
            }
        }
        out
    }
}

/// Dense network exported by `ml/train.py`.
pub struct Model {
    layers: Vec<Layer>,
    pub created_at: String,
}

impl Model {
    pub fn load(path: &Path) -> anyhow::Result<Model> {
        let raw = std::fs::read(path).with_context(|| format!("reading {}", path.display()))?;
        Model::from_json(&raw)
    }

    pub fn from_json(raw: &[u8]) -> anyhow::Result<Model> {
        let file: ModelFile = serde_json::from_slice(raw)?;
        ensure!(file.format == "tysiac-mlp", "unsupported model format '{}'", file.format);
        ensure!(
            file.feature_version == FEATURE_VERSION,
            "model feature version {} does not match server version {FEATURE_VERSION}",
            file.feature_version
        );
        let mut size = FEATURE_SIZE;
        let mut layers = Vec::with_capacity(file.layers.len());
        for (i, layer) in file.layers.into_iter().enumerate() {
            let LayerFile { rows, cols, weights, bias, activation } = layer;
            ensure!(cols == size, "layer {i} takes {cols} inputs, expected {size}");
            ensure!(rows > 0 && weights.len() == rows * cols && bias.len() == rows, "layer {i} has a wrong size");
            let columns = (0..cols).flat_map(|c| (0..rows).map(move |r| r * cols + c)).map(|at| weights[at]).collect();
            layers.push(Layer { columns, bias, relu: activation.as_deref() == Some("relu") });
            size = rows;
        }
        ensure!(!layers.is_empty() && size == ACTION_SIZE, "model output size does not match the action space");
        Ok(Model { layers, created_at: file.created_at.unwrap_or_else(|| "unknown".into()) })
    }

    pub fn forward(&self, input: Vec<f32>) -> Vec<f32> {
        self.layers.iter().fold(input, |x, layer| layer.apply(&x))
    }
}
