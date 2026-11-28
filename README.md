# Smart Tourism | AI-Powered Landmark Discovery

Smart Tourism is an AI-powered platform for discovering Saudi landmarks and cultural sites, built to close the gap between generic travel information and explanations that actually match who's reading them. Rather than showing every visitor the same static description, the platform uses an embedded AI layer to adjust each explanation to the reader's age group.

---

## Deployment

Not yet deployed — the platform is still in early development. A live link will be added once an initial working build is ready.

---

## Project Overview

### Purpose

Most tourism content is one-size-fits-all: the same paragraph for a curious child, a school-age teenager, and an adult researcher. Smart Tourism replaces that with a layer of AI-generated explanation — using Qwen — that reshapes the same underlying facts about a landmark to fit the reader.

### Objectives

- **Accessible Discovery** — Make it fast to search, browse, and land on the right Saudi landmark, whether by name or by category.
- **Audience-Aware Explanation** — Generate a version of each landmark's story that fits the selected age group, without losing accuracy.
- **Dependable Infrastructure** — Build on Firebase and a clear layered architecture so the platform stays stable as features are added.

---

## Key Features

- **Landmark Search** — Search by name or keyword to quickly find a specific landmark.
- **Landmark Details** — A dedicated page per landmark covering history, location, and cultural significance.
- **Explore by Category** — Browse landmarks grouped by type: heritage sites, natural landmarks, historic districts.
- **Personalized AI Explanation** — Qwen generates an explanation adapted to the selected audience: Child, Teenager, or Adult.
- **AI Tourism Assistant** — Ask an open-ended question and get pointed toward landmarks that match your interests.
- **Web-Grounded Answers** — When the platform's own records don't cover a question, the assistant fetches the relevant Wikipedia article (Arabic or English) and Qwen answers from it, with the source linked under the answer. A landmark's article is matched by name and checked against the landmark's coordinates; for general questions Qwen decides what to search for, or that the platform's records are enough (retrieval-augmented generation).
- **Qwen-Selected Photos** — Landmark photos come from Wikimedia Commons. `scripts/propose-landmark-images.mjs` gathers candidate photos from each landmark's Wikipedia article and geotagged Commons photos near it; a Qwen vision model rejects signs, maps, satellite views and photos of other places, rates the rest, and picks the best. Each photo is shown with its author and license.

---

## Technology Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js + React |
| Backend Services | Firebase |
| Database | Firestore |
| Authentication | Firebase Authentication |
| AI Integration | OpenRouter (Qwen3 for answers, Qwen vision for photos); Ollama (Qwen2.5 7B) locally |
| Web Sources | Wikipedia and Wikimedia Commons APIs |
| Source Control | GitHub |
| Deployment | Vercel |

---

## Project Status

This project is under active development. Core architecture, technology selection, and initial cloud infrastructure (Firebase, Firestore, Authentication) are in place. Application development is starting next.

---

