> **MethodDka Ecosystem**: This repository is part of the high-precision polynomial root solver project.
> Available across all 6 distributions:
> [📦 Core (CUI)](https://github.com/YoshiakiKoizumija142397/method-dka-core) | 
> [🖥️ Win11 (GUI)](https://github.com/YoshiakiKoizumija142397/MethodDkaWindows11) | 
> [🌐 Web (PWA)](https://github.com/YoshiakiKoizumija142397/MethodDka) | 
> [📱 Android (Java)](https://github.com/YoshiakiKoizumija142397) | 
> [📜 N88-BASIC](https://github.com/YoshiakiKoizumija142397/MethodDkaN88BASIC) | 
> [📜 VB Express](https://github.com/YoshiakiKoizumija142397/MethodDkaVBExpressEdition)

---
# MethodDka (Up to Degree 1000, Hierarchical Multi-Precision [600-Digit / BigInt Preprocessing → 500-Digit DKA → Up to 180-Digit-Format Output] Polynomial Solver Web App)

[日本語](README.md) | [English](#-english-overview)

---

## 🇬🇧 English Overview

*MethodDka* is a polynomial numerical solver and factorization web application operating on HTML and JavaScript. Aiming at up to 180-digit output formatting for degree-200 polynomials (such as the degree-200 Wilkinson polynomial), it adopts a three-tier hierarchical multi-precision design: **600-digit precision** for non-integer preprocessing (and **exact BigInt arithmetic** for integer coefficients), **500-digit internal arithmetic** in the DKA (Durand-Kerner-Aberth) solver powered by `Decimal.js`, and **up to 180-digit output formatting** (displaying the real part to 180 significant digits and rounding the imaginary part to the nearest $10^{-180}$). Output length does not guarantee correct significant digits.

In a tested degree-20 Wilkinson benchmark against the known roots 1–20, real parts agreed to approximately 247–258 digits; this validates that benchmark run only, not other inputs or executions.

Version 3.6.1 introduces **Root-wise Convergence Locking**, bypassing iterations for individual roots that have already reached the required tolerance, and **Stagnation Detection** as an early exit strategy to halt redundant calculations when correction magnitudes plateau. It also maintains the 180-digit display rounding aligned with the $\le 10^{-180}$ backward-error check and green-highlight pass validation, alongside Yun's square-free decomposition for preprocessing. For high-degree dense root verification, development proceeds in stages: **completing debugging and convergence verification on the degree-150 Wilkinson polynomial first, then advancing to degree-200 Wilkinson polynomial verification and convergence improvement**.

---

## 📋 System Specifications (Technical Specifications - v3.6.1)

| Item | Detailed Specifications (v3.6.1) |
| --- | --- |
| **Core Solver** | DKA Method (Durand-Kerner-Aberth Simultaneous Root-Finding Method) |
| **Arithmetic Precision Hierarchy** | **Three-Tier Hierarchical Multi-Precision Design**<br><br>・ Preprocessing Phase (Top Layer): **Exact BigInt arithmetic** for integer coefficients; **fixed 600-digit precision** for non-integer coefficients (providing margin against conditioning amplification for degree-200 / 180-digit targets)<br><br>・ Post-process DKA Solver: **500-digit internal precision** via `Decimal.js` (providing margin and guard digits for degree-200 / 180-digit targets)<br><br>・ Output Display: **Formatted to at most 180 digits** (real part to 180 significant digits, imaginary part rounded to $10^{-180}$; output length does not guarantee correct significant digits) |
| **Convergence, Stagnation & Residual Criteria** | ・ Convergence Threshold: Roots whose scaled-space correction magnitude satisfies $|\Delta y_i| \le \mathbf{10^{-220}}$ ($\epsilon_{\text{conv}} = 10^{-220}$) are marked iteration-converged and locked individually<br><br>・ Stagnation Condition: Exits early when correction magnitude reduction stalls across consecutive monitoring steps<br><br>・ Residual Pass Criteria: Roots with normalized backward error and reconstruction residual **$\le 10^{-180}$** are highlighted in green (Pass) as numerical check indicators, not proofs of true error or exact significant digits |
| **Automatic Preprocessing (GCD)** | **Yun's Square-free Decomposition**<br><br>・ Calculation of $\gcd(P, P')$ using the Euclidean algorithm with derivative polynomial $P'(x)$<br><br>・ Extraction of multiplicity-specific square-free factors $Q_k(x)$ using exact BigInt pseudo-remainder sequences for integer coefficients, or 600-digit arithmetic and dynamic polynomial division (`polyDivide`) for non-integer coefficients<br><br>・ Automatic calculation of multiplicity $m$ and result expansion processing |
| **Loop Control Method** | **Root-wise Convergence Locking**<br><br>・ Bypasses iterations for individual roots that have already reached the convergence threshold $\epsilon_{\text{conv}} = 10^{-220}$, focusing computational resources only on unconverged roots. |
| **Early Exit Validation** | **Correction Magnitude Threshold & Stagnation Detection**<br><br>・ Halts redundant calculations when correction magnitudes plateau or decrease rates stagnate, preventing unnecessary iterations up to the safety lock limit. |
| **Safety Guard Mechanism** | Validates division remainders, square-freeness of each factor, and reconstructed degree. On failure, logs diagnostics and passes the original polynomial to DKA. |
| **Numerical Stabilization** | Non-integer preprocessing and each DKA factor are scaled independently with $x=S y$, using a Fujiwara root bound |
| **Initial Value Placement** | Aberth initial values are placed on a circle in the scaled variable $y$ |
| **Supported Maximum Degree** | Up to 1000th degree ($n \le 1000$) |
| **Polynomial Evaluation** | High-precision direct polynomial evaluation via Horner's Method |
| **Safety Lock** | Default limit of **5,000 iterations per factor** (configurable from 10 to 50,000 in the input); outputs the current roots and final correction magnitudes when the limit is reached |
| **Result Processing** | Real part ascending sort, complex number notation ($a + bi$), multiplicity display, final DKA correction, per-root normalized residual, and coefficient reconstruction residual from the full root set. **Roots passing the $\le 10^{-180}$ residual check are highlighted in green (Pass).** |
| **Operating Environment** | Calculations run client-side (HTML5 / JavaScript ES6+). The calculation page loads `Decimal.js` from a CDN, so an internet connection is required unless the library is cached; optional Gemini Pro explanations also require an internet connection |

---

## 🚀 Key Features & Highlights (v3.6.1)

1. **Hierarchical Multi-Precision Design (600-Digit / BigInt Preprocessing → 500-Digit DKA → Up to 180-Digit Output)**:
- Designed with precision stepping down from upstream to downstream: **600 digits** for non-integer preprocessing (**exact BigInt** for integer coefficients), **500 digits** for DKA internal computation, and **up to 180-digit output formatting**, giving margin for degree-200 / 180-digit targets.
- Higher upstream precision helps prevent rounding error in GCD, polynomial division, and Yun decomposition from entering the DKA stage.

2. **High-Degree Convergence Optimization (New in v3.6.1)**:
- Implements Root-wise Convergence Locking ($\epsilon_{\text{conv}} = 10^{-220}$) to skip updates for roots that have already converged.
- Adds Stagnation Detection to monitor the decrease rate of correction magnitudes, triggering an early exit when precision plateaus, supporting staged verification on degree-150 and degree-200 Wilkinson polynomials.

3. **Display & Validation Normalization**:
- Output display formatting aligns with the $\le 10^{-180}$ backward-error check, and roots satisfying the residual criteria are highlighted in green (Pass status) on the UI.

4. **Yun Square-Free Decomposition**:
- Exact BigInt GCD and division are used for integer coefficients; otherwise 600-digit precision is used. Root groups $Q_k(x)$ are separated by multiplicity, then square-freeness and degree reconstruction are checked.

5. **Dynamic Tracking Polynomial Long Division**:
- Constantly monitors the highest degree and dynamically calculates degree differences (`shift`) to write coefficients into the correct index positions, preventing misalignment.

6. **Intelligent Safety Guard**:
- If division remainders, factor square-freeness, or degree reconstruction fail validation, diagnostics are logged and the original polynomial is passed to the existing DKA engine.

7. **Auto-scaled DKA**:
- Non-integer preprocessing and each square-free factor are scaled with the Fujiwara bound $S=2\max_i \vert{}a_i\vert{}^{1/i}$. A correction magnitude is not a bound on the true error, and scaling does not guarantee convergence for every polynomial.

8. **Pro Debug Analyzer (Internal Visualization Mode)**:
- Real-time dumping of all preprocessing steps onto a dedicated black-background panel to support development and verification.

9. **Real-Time Progress & Timer UI**:
- Real-time rendering of iterative loop progress percentage, elapsed time, estimated remaining time, and complete convergence count.

10. **Flexible Batch Paste & Multilingual Support**:
- Supports batch pasting of descending ($a_n \dots a_0$) coefficient delimited values, and instant language toggling between Japanese and English.

11. **Client-side Calculation & Privacy**:
- Polynomial calculations run in the browser. Coefficients and results are not sent externally unless the optional Gemini explanation is requested.

12. **Optional Gemini Pro AI Explanations**:
- Get explanations in Japanese or English. Coefficients and roots are sent to the Google Gemini API only when requested; the API key field is cleared on submission.

---

## 📦 Distribution Formats

This project is distributed and provided in the following three formats to best suit your environment:

1. **Online Version (GitHub Pages): v3.6.1**
- **Supports all OS**. No installation required; instantly accessible directly from your browser.

2. **Offline Version (ZIP Download): v3.6.1**
- **Supports all OS**. Download the ZIP file from the repository, extract it, and open `MethodDka.html` in your browser to run it locally (offline usage supported, excluding initial library loading and AI explanation features).

3. **Installer Version (MSI Package): v3.6.1**
- **Windows 11 26H2 compatible** offline desktop package (updated to `v3.6.1` alongside `MethodDkaWindows11`).

---

## ⏱ Operational Performance & Recommended Environment (Measured Example)

**Precision interpretation:** The output digits describe the display format, not guaranteed correct significant digits. A normalized residual is a numerical backward-error indicator.

**【Test Environment (Windows 11 Home / 8th Gen Intel Core i7 / 16GB RAM)】**

- **Multiple Root Test Case $(x^2+1)^2 = 0$ ($x^4 + 2x^2 + 1 = 0$)**:
  - **Preprocessing**: Instantly detects GCD = $x^2+1$ and multiplicity 2 via exact integer handling.
  - **Total Calculation Time**: **< 0.01 seconds (Instantaneous)**
  - **Result**: All 4 roots ($+i, +i, -i, -i$) are obtained. The displayed correction is the final DKA iteration correction, not a bound on the true error.

- **20th-Degree Wilkinson Polynomial $W_{20}(x) = \prod_{i=1}^{20} (x - i)$**:
  - **Measured example (one run)**: Elapsed time was **00:00:07**, with **110** total factor iterations; **20/20** roots converged and passed the residual check.

- **50th-Degree Wilkinson Polynomial $W_{50}(x) = \prod_{i=1}^{50} (x - i)$**:
  - **Measured example (one run)**: Elapsed time was **00:01:56**, with **308** total factor iterations; **50/50** roots converged and passed the residual check.

- **100th-Degree Wilkinson Polynomial $W_{100}(x) = \prod_{i=1}^{100} (x - i)$**:
  - **v3.6.1 measured example**: Thanks to Root-wise Convergence Locking and Stagnation Detection, iteration overhead has been drastically reduced. All 100 roots resolve as integers 1 to 100 and are highlighted in green as Passed.

- **Degree-150 and Degree-200 Wilkinson Polynomials**: **Debugging and convergence verification of the degree-150 Wilkinson polynomial are completed first before advancing to degree-200 Wilkinson polynomial verification and convergence improvement.**

---

## 🎧 Application Example: Digital Channel Divider for Hi-Res Audio

The numerical engine has been used as an example in FIR filter design for a multi-amplifier setup using the 3-way speaker **SONY SS-CS5**. The displayed digits and residual checks do not certify filter accuracy; designs for real equipment require independent validation and safe testing.

---

## 🧪 Testing Procedure

1. Access the [MethodDka Live Demo](https://yoshiakikoizumija142397.github.io/MethodDka/).
2. Paste multiple root test coefficients (e.g., `1, 0, 2, 0, 1`) or Wilkinson coefficients into the "Coefficient Batch Paste" field and click "Apply All".
3. Press the "🚀 Start High-Precision Numerical Calculation!" button to check the Pro Analyzer logs and calculation results.
4. To try Gemini explanations, enter your Gemini API key in the results panel and request an explanation. The coefficients and results are sent to Google for that request.

---

---

# 📄 Software Requirements Specification (SRS)

**Project Name**: MethodDka (v3.6.1)  
**Document Type**: System Requirements Definition & Design Specification (Hierarchical Multi-Precision & Convergence Criteria)

## 1. Overview and Development Objectives

This specification defines *MethodDka* v3.6.1, a browser- and local-environment-capable polynomial numerical solver supporting up to degree 1000.

To support up to 180-digit output formatting on degree-200 polynomials (such as the degree-200 Wilkinson polynomial), the system adopts a three-tier hierarchical multi-precision design: **600-digit precision for non-integer preprocessing (exact BigInt arithmetic for integer coefficients) → 500-digit internal arithmetic for the DKA solver → up to 180-digit output formatting**. Higher upstream precision helps prevent rounding error in Yun decomposition, polynomial division, and GCD from entering the downstream DKA solver.

In addition, this specification explicitly defines the convergence threshold criteria ($\epsilon_{\text{conv}} = 10^{-220}$), stagnation detection (early exit) conditions, and post-solve residual Pass criteria ($\le 10^{-180}$) so implementation and benchmark verification remain consistent. Verification proceeds in stages: **debugging and convergence verification of the degree-150 Wilkinson polynomial are completed first before advancing to degree-200 Wilkinson polynomial verification and convergence improvement**.

> Displayed digits, normalized residuals, final corrections, and reconstruction errors are numerical indicators, not proofs or guarantees of true error or exact significant digits. In a tested degree-20 Wilkinson benchmark against the known roots 1–20, real parts agreed to approximately 247–258 digits; this validates that benchmark run only, not other inputs or executions.

## 2. System Architecture & Hierarchical Multi-Precision Design

This system adopts a hierarchical multi-precision pipeline in which precision steps down from upstream to downstream stages.

1. **Preprocessing Phase (Pre-processing Pipeline / Top Precision Layer)**
   - **Arithmetic Precision**: **Exact BigInt arithmetic** for integer coefficients; **fixed 600-digit precision** for non-integer coefficients (providing margin above the 500-digit DKA layer for degree-200 / 180-digit targets)
   - **Threshold Specification**: Exact divisibility (zero remainder) for integer coefficients; strict tolerance $\epsilon_{\text{pre}}$ (e.g., $10^{-250}$) matched to 600-digit precision for non-integer coefficients
   - **Key Functions**:
     - For integer coefficients: Yun decomposition using exact BigInt pseudo-remainder GCD and exact polynomial division
     - For non-integer coefficients: derivative polynomial generation (`derivativePoly`), Euclidean GCD (`polyGCD`), and dynamic polynomial division (`polyDivide`) at 600-digit precision
     - Extraction of square-free factor $Q_k(x)$ for each multiplicity $k$
     - Validation of exact divisibility or division remainders, square-freeness, and weighted reconstructed degree

2. **Post-process Solver Phase (DKA Engine Pipeline / 500-Digit Precision Layer)**
   - **Arithmetic Precision**: **500-digit internal precision** via `Decimal.js` (output formatted to at most 180 digits; guard digits preserved for numerical stability)
   - **Convergence Threshold**: Individual roots whose scaled-space correction magnitude satisfies $|\Delta y_i| \le \mathbf{10^{-220}}$ ($\epsilon_{\text{conv}} = 10^{-220}$) are marked as iteration-converged and locked via **Root-wise Convergence Locking**.
   - **Stagnation Detection Conditions (Early Exit)**: When correction magnitudes plateau or their decrease rate stalls across consecutive monitoring steps (indicating rounding or conditioning limits), the solver exits the loop early rather than wasting iterations up to the safety lock limit.
   - **Key Functions**:
     - Sends each verified square-free factor $Q_k(x)$ to the Durand-Kerner-Aberth solver sequentially and expands results by multiplicity $k$.
     - Focuses computation on unconverged, unlocked roots under a safety lock (default 5,000 iterations per factor; configurable from 10 to 50,000) or early exit on stagnation.
     - On validation failure, logs diagnostics and hands the original polynomial to the DKA engine.

## 3. Preprocessing Module Detailed Design

### 3.1 Dynamic Tracking Polynomial Long Division (`polyDivide`)
- In descending arrays `[a_n, ..., a_0]`, based on the degree difference `degA - degB`, coefficients are written precisely to the correct index positions of the quotient coefficient array `Q` at each division step.
- Dynamic trimming via `trimLeadingZeros` is constantly executed to prevent array breakdown.

### 3.2 Robust Euclidean Algorithm (`polyGCD`)
- For non-integer coefficients at 600-digit precision, loops execute until the degree of the divisor $B_{\text{curr}}$ becomes 0 or the remainder magnitude falls at or below the preprocessing threshold $\epsilon_{\text{pre}}$.
- Integer coefficients use an exact BigInt pseudo-remainder sequence and exact polynomial division.
- The resulting GCD and Yun factors are checked for square-freeness and weighted degree reconstruction.

### 3.3 Yun Decomposition Validation and Fallback
- For non-integer coefficients, validate that each division remainder is within threshold; integer-coefficient divisions are checked for exact divisibility. All factors are checked for square-freeness and the residual GCD must be constant.
- Validate the weighted degree identity $\sum_k k \cdot \deg(Q_k) = \deg(P)$.
- On validation failure, log diagnostics and hand the original polynomial to DKA. Mixed multiplicities are not rejected by degree ratio.

## 4. Convergence, Residual Evaluation & User Interface (UI) Requirements

- **Residual Pass Criteria**: Compute per-root normalized residuals (backward error) and full-root coefficient reconstruction residual. **Roots with residual $\le 10^{-180}$ are highlighted in green (Pass)** regardless of whether the iteration cap was reached (a numerical check indicator, not a proof or guarantee of true error or exact significant digits).
- **Display Formatting Criteria**: Display the real part to 180 significant digits and round the imaginary part to the nearest $10^{-180}$ (up-to-180-digit format output).
- **Pro Debug Analyzer**: Toggle display of internal processing steps and convergence/stagnation diagnostics on screen as structured text.
- **Real-Time Progress Panel**: Dynamic rendering of iterative loop count, elapsed time, and progress bar percentage.
- **Multilingual Support**: Instant switching capability between Japanese and English.

---

## 🌐 Official Page & Repository

- **Web App (Live Demo):** [MethodDka Live Demo](https://yoshiakikoizumija142397.github.io/MethodDka/)
- **GitHub Repository:** [MethodDka Repository](https://github.com/YoshiakiKoizumija142397/MethodDka)

---

## 📜 License & Developer Information

- **Developer**: Yoshiaki Koizumi
- **Version**: v3.6.1
- **License**: MIT License