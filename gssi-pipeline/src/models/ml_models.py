import pandas as pd
import numpy as np
from sklearn.model_selection import TimeSeriesSplit
from sklearn.metrics import mean_squared_error, mean_absolute_error
from sklearn.preprocessing import StandardScaler
import xgboost as xgb
import warnings

warnings.filterwarnings("ignore")


class GSSIForecaster:
    """
    Multi-horizon GSSI forecaster using XGBoost + LSTM ensemble.
    Forecasts GSSI 1, 3, and 6 months ahead.
    """

    def __init__(self, features: pd.DataFrame, gssi_col: str = "gssi"):
        self.features = features.copy()
        self.gssi_col = gssi_col
        self.models = {}
        self.scalers = {}
        self.horizons = [1, 3, 6]

    def create_targets(self, horizons=None):
        if horizons:
            self.horizons = horizons
        for h in self.horizons:
            self.features[f"target_{h}m"] = self.features[self.gssi_col].shift(-h)

    def get_feature_cols(self):
        exclude = [f"target_{h}m" for h in self.horizons] + ["regime", "date"]
        return [c for c in self.features.columns if c not in exclude]

    def train_xgboost(self, horizon: int, n_splits: int = 5):
        target = f"target_{horizon}m"
        feat_cols = self.get_feature_cols()

        df = self.features[feat_cols + [target]].dropna()
        X = df[feat_cols].values
        y = df[target].values

        scaler = StandardScaler()
        X_scaled = scaler.fit_transform(X)
        self.scalers[f"xgb_{horizon}m"] = scaler

        tscv = TimeSeriesSplit(n_splits=n_splits)
        cv_scores = []

        for train_idx, val_idx in tscv.split(X_scaled):
            X_train, X_val = X_scaled[train_idx], X_scaled[val_idx]
            y_train, y_val = y[train_idx], y[val_idx]

            model = xgb.XGBRegressor(
                n_estimators=200,
                max_depth=4,
                learning_rate=0.05,
                subsample=0.8,
                colsample_bytree=0.8,
                reg_alpha=0.1,
                reg_lambda=1.0,
                random_state=42,
            )
            model.fit(X_train, y_train, eval_set=[(X_val, y_val)], verbose=False)

            preds = model.predict(X_val)
            rmse = np.sqrt(mean_squared_error(y_val, preds))
            mae = mean_absolute_error(y_val, preds)
            cv_scores.append({"rmse": rmse, "mae": mae})

        final_model = xgb.XGBRegressor(
            n_estimators=200,
            max_depth=4,
            learning_rate=0.05,
            subsample=0.8,
            colsample_bytree=0.8,
            reg_alpha=0.1,
            reg_lambda=1.0,
            random_state=42,
        )
        final_model.fit(X_scaled, y, verbose=False)

        self.models[f"xgb_{horizon}m"] = final_model

        avg_rmse = np.mean([s["rmse"] for s in cv_scores])
        avg_mae = np.mean([s["mae"] for s in cv_scores])

        print(f"  XGBoost {horizon}m-ahead: RMSE={avg_rmse:.3f}, MAE={avg_mae:.3f}")

        return final_model, cv_scores

    def get_feature_importance(self, horizon: int, top_n: int = 15):
        model = self.models[f"xgb_{horizon}m"]
        feat_cols = self.get_feature_cols()

        importance = pd.Series(
            model.feature_importances_, index=feat_cols
        ).sort_values(ascending=False)

        print(f"\n  Top {top_n} features for {horizon}m forecast:")
        for feat, imp in importance.head(top_n).items():
            print(f"    {feat:30s} {imp:.4f}")

        return importance

    def train_lstm(self, horizon: int, seq_len: int = 12):
        try:
            import torch
            import torch.nn as nn
        except ImportError:
            print("  LSTM skipped (PyTorch not installed)")
            return None

        target = f"target_{horizon}m"
        feat_cols = self.get_feature_cols()

        df = self.features[feat_cols + [target]].dropna()

        scaler = StandardScaler()
        X_all = scaler.fit_transform(df[feat_cols].values)
        y_all = df[target].values

        X_seq, y_seq = [], []
        for i in range(seq_len, len(X_all)):
            X_seq.append(X_all[i - seq_len : i])
            y_seq.append(y_all[i])

        X_seq = np.array(X_seq)
        y_seq = np.array(y_seq)

        split = int(len(X_seq) * 0.8)
        X_train, X_val = X_seq[:split], X_seq[split:]
        y_train, y_val = y_seq[:split], y_seq[split:]

        class LSTMModel(nn.Module):
            def __init__(self, input_dim, hidden_dim=64, num_layers=2):
                super().__init__()
                self.lstm = nn.LSTM(
                    input_dim, hidden_dim, num_layers, batch_first=True, dropout=0.2
                )
                self.fc = nn.Linear(hidden_dim, 1)

            def forward(self, x):
                out, _ = self.lstm(x)
                return self.fc(out[:, -1, :]).squeeze()

        input_dim = X_train.shape[2]
        model = LSTMModel(input_dim)
        optimizer = torch.optim.Adam(model.parameters(), lr=0.001)
        criterion = nn.MSELoss()

        X_t = torch.FloatTensor(X_train)
        y_t = torch.FloatTensor(y_train)
        X_v = torch.FloatTensor(X_val)
        y_v = torch.FloatTensor(y_val)

        model.train()
        for epoch in range(100):
            optimizer.zero_grad()
            pred = model(X_t)
            loss = criterion(pred, y_t)
            loss.backward()
            optimizer.step()

        model.eval()
        with torch.no_grad():
            val_pred = model(X_v).numpy()

        rmse = np.sqrt(mean_squared_error(y_val, val_pred))
        print(f"  LSTM {horizon}m-ahead: Val RMSE={rmse:.3f}")

        self.models[f"lstm_{horizon}m"] = model
        self.scalers[f"lstm_{horizon}m"] = scaler

        return model

    def train_all(self):
        self.create_targets()

        print("=" * 60)
        print("TRAINING FORECASTING MODELS")
        print("=" * 60)

        results = {}
        for h in self.horizons:
            print(f"\n  -- Horizon: {h} months --")
            xgb_model, xgb_scores = self.train_xgboost(h)
            self.get_feature_importance(h, top_n=10)
            lstm_model = self.train_lstm(h)
            results[h] = {"xgb": xgb_scores, "lstm": lstm_model}

        return results

    def predict(self, latest_features: pd.DataFrame) -> dict:
        feat_cols = self.get_feature_cols()
        predictions = {}

        for h in self.horizons:
            xgb_key = f"xgb_{h}m"
            if xgb_key in self.models:
                X = latest_features[feat_cols].iloc[-1:].values
                X_scaled = self.scalers[xgb_key].transform(X)
                pred = self.models[xgb_key].predict(X_scaled)[0]
                predictions[f"{h}m_ahead"] = round(float(pred), 3)

        return predictions
