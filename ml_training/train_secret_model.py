import math
import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import classification_report, f1_score, precision_score, recall_score
from sklearn.model_selection import train_test_split


def calculate_entropy(text: str) -> float:
    if not text:
        return 0.0
    freq = {}
    for ch in text:
        freq[ch] = freq.get(ch, 0) + 1
    length = len(text)
    return -sum((count / length) * math.log2(count / length) for count in freq.values())


def extract_features(token: str, has_sensitive_context: bool) -> list[float]:
    entropy = calculate_entropy(token)
    norm_length = min(len(token) / 40.0, 1.5)
    non_alpha = sum(1 for ch in token if not ch.isalpha()) / max(len(token), 1)
    context_flag = 1.0 if has_sensitive_context else 0.0
    return [entropy, norm_length, non_alpha, context_flag]


def build_synthetic_dataset():
    rng = np.random.default_rng(42)
    alphabet = list("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=_-")
    benign_words = [
        "ReleaseChecklist", "MarketingCampaign", "JiraIssueTracker", "ConfluencePage",
        "FrontendComponent", "DeploymentPipeline", "SprintRetrospective", "DesignDocument",
        "CustomerFeedback", "PerformanceMetric", "AuthenticationFlow", "DatabaseSchema"
    ]

    X, y = [], []

    # Positive class (1): High-entropy API keys / bearer tokens / secrets
    for _ in range(300):
        length = int(rng.integers(20, 44))
        secret = "".join(rng.choice(alphabet, size=length))
        has_ctx = bool(rng.random() < 0.85)
        X.append(extract_features(secret, has_ctx))
        y.append(1)

    # Negative class (0): Normal camelCase identifiers, ticket IDs, benign strings
    for _ in range(300):
        base = str(rng.choice(benign_words))
        suffix = str(rng.integers(10, 999))
        token = f"{base}_{suffix}"
        has_ctx = bool(rng.random() < 0.10)
        X.append(extract_features(token, has_ctx))
        y.append(0)

    return np.array(X), np.array(y)


if __name__ == "__main__":
    X, y = build_synthetic_dataset()
    X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.25, random_state=42)

    clf = LogisticRegression(random_state=42)
    clf.fit(X_train, y_train)

    preds = clf.predict(X_test)
    print("=== ShipGate Secret Classifier Evaluation ===")
    print(f"Precision: {precision_score(y_test, preds):.2f}")
    print(f"Recall:    {recall_score(y_test, preds):.2f}")
    print(f"F1-Score:  {f1_score(y_test, preds):.2f}\n")
    print(classification_report(y_test, preds, target_names=["Benign Token", "Leaked Secret"]))

    print("Exported Weights for JS Inference (src/resolvers/secretScanner.js):")
    print("Weights [entropy, normLength, nonAlphaRatio, contextFlag]:", np.round(clf.coef_[0], 2).tolist())
    print("Bias:", round(float(clf.intercept_[0]), 2))
