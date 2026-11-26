<?php

namespace App\Support;

class WorkerMlRecommender
{
    /**
     * Positive and negative feedback lexicon with sentiment weights
     * used for Naive Bayes / Sentiment Log-Likelihood training on client review comments.
     */
    private const POSITIVE_LEXICON = [
        'excellent' => 1.8, 'great' => 1.4, 'good' => 1.1, 'helpful' => 1.3, 'fast' => 1.4,
        'quick' => 1.3, 'clean' => 1.3, 'neat' => 1.3, 'professional' => 1.7, 'reliable' => 1.7,
        'honest' => 1.6, 'affordable' => 1.4, 'fair' => 1.2, 'skilled' => 1.6, 'expert' => 1.7,
        'polite' => 1.3, 'punctual' => 1.6, 'ontime' => 1.5, 'thorough' => 1.5, 'recommend' => 1.6,
        'recommended' => 1.6, 'friendly' => 1.2, 'efficient' => 1.5, 'quality' => 1.5, 'fixed' => 1.3,
        'solved' => 1.4, 'repaired' => 1.2, 'perfect' => 1.7, 'amazing' => 1.7, 'awesome' => 1.6,
        'satisfied' => 1.5, 'trustworthy' => 1.7, 'courteous' => 1.4, 'maayos' => 1.6, 'mabilis' => 1.5,
        'magaling' => 1.7, 'mabait' => 1.4, 'pulido' => 1.7, 'sulit' => 1.5, 'husay' => 1.6,
    ];

    private const NEGATIVE_LEXICON = [
        'late' => -1.6, 'slow' => -1.3, 'rude' => -1.8, 'messy' => -1.5, 'expensive' => -1.2,
        'overpriced' => -1.5, 'incomplete' => -1.7, 'broken' => -1.4, 'bad' => -1.6, 'poor' => -1.6,
        'worst' => -2.0, 'unprofessional' => -1.8, 'delayed' => -1.4, 'careless' => -1.6, 'issue' => -0.8,
        'problem' => -0.7, 'pangit' => -1.6, 'mabagal' => -1.4, 'mahal' => -1.1,
    ];

    private const STOP_WORDS = [
        'the', 'and', 'for', 'with', 'that', 'this', 'from', 'was', 'were', 'are', 'very', 'our',
        'his', 'her', 'they', 'them', 'have', 'had', 'has', 'not', 'but', 'all', 'can', 'will',
        'job', 'work', 'worker', 'service', 'client', 'ang', 'mga', 'sa', 'ng', 'na', 'at', 'ay',
    ];

    /**
     * Train a per-worker ML profile from historical ratings_reviews and completed service_requests.
     *
     * Combines:
     * 1. Empirical Bayesian Shrinkage (Dirichlet/Gaussian prior smoothing) on star ratings
     * 2. Sentiment Log-Likelihood scoring on client feedback text
     * 3. TF-IDF Keyword Vector extraction from positive reviews (rating >= 4) & job descriptions
     * 4. Per-category specialization posterior scores
     *
     * @param  iterable<object>  $reviews  Rows with rating_score, review_comment, category_id, category_name, job_description, created_at
     */
    public static function trainWorkerProfile(iterable $reviews, float $priorMean = 4.2, float $priorWeight = 2.0): array
    {
        $reviewList = is_array($reviews) ? $reviews : iterator_to_array($reviews);
        $count = count($reviewList);

        $distribution = [5 => 0, 4 => 0, 3 => 0, 2 => 0, 1 => 0];
        $ratingSum = 0.0;
        $sentimentRawSum = 0.0;
        $termWeights = [];
        $categoryPosteriors = [];
        $categoryBuckets = [];
        $positiveTags = [];

        foreach ($reviewList as $rev) {
            $stars = max(1, min(5, (int) ($rev->rating_score ?? 5)));
            $distribution[$stars] = ($distribution[$stars] ?? 0) + 1;
            $ratingSum += $stars;

            $comment = trim((string) ($rev->review_comment ?? ''));
            $jobDesc = trim((string) ($rev->job_description ?? ''));
            $catName = trim((string) ($rev->category_name ?? ''));
            $catId = (int) ($rev->category_id ?? 0);

            if ($catId > 0) {
                $categoryBuckets[$catId] ??= ['name' => $catName, 'sum' => 0.0, 'count' => 0, 'sentiment' => 0.0, 'terms' => []];
                $categoryBuckets[$catId]['sum'] += $stars;
                $categoryBuckets[$catId]['count']++;
            }

            // Analyze sentiment of review comment + star polarity prior
            $starPolarity = ($stars - 3.0) * 0.45; // -0.9 to +0.9
            $lexiconScore = 0.0;
            $tokens = self::tokenize($comment.' '.$jobDesc.' '.$catName);

            foreach (self::tokenize($comment) as $token) {
                if (isset(self::POSITIVE_LEXICON[$token])) {
                    $lexiconScore += self::POSITIVE_LEXICON[$token];
                    if ($stars >= 4) {
                        $positiveTags[$token] = ($positiveTags[$token] ?? 0) + 1;
                    }
                }
                if (isset(self::NEGATIVE_LEXICON[$token])) {
                    $lexiconScore += self::NEGATIVE_LEXICON[$token];
                }
            }

            $reviewSentiment = max(-2.5, min(2.5, $starPolarity + ($lexiconScore * 0.35)));
            $sentimentRawSum += $reviewSentiment;

            if ($catId > 0) {
                $categoryBuckets[$catId]['sentiment'] += $reviewSentiment;
            }

            // Train TF-IDF style weighted term vector from positive/neutral experiences
            $ratingMultiplier = $stars >= 5 ? 1.5 : ($stars === 4 ? 1.15 : ($stars === 3 ? 0.5 : -0.4));
            foreach ($tokens as $token) {
                if (strlen($token) < 3 || in_array($token, self::STOP_WORDS, true)) {
                    continue;
                }
                $termWeights[$token] = round(($termWeights[$token] ?? 0.0) + $ratingMultiplier, 3);
                if ($catId > 0 && $ratingMultiplier > 0) {
                    $categoryBuckets[$catId]['terms'][$token] = round(($categoryBuckets[$catId]['terms'][$token] ?? 0.0) + $ratingMultiplier, 3);
                }
            }
        }

        // 1. Empirical Bayes rating posterior: (priorWeight * priorMean + sum) / (priorWeight + count)
        $bayesianRating = round((($priorWeight * $priorMean) + $ratingSum) / ($priorWeight + $count), 2);

        // 2. Sentiment score normalized to 0..100 (sigmoid-like mapping centered at 78 for neutral-positive)
        $avgSentiment = $count > 0 ? ($sentimentRawSum / $count) : 0.35;
        $sentimentScore = (int) round(max(20, min(99, 72 + ($avgSentiment * 14))));
        $sentimentLabel = $sentimentScore >= 85
            ? 'Highly Positive'
            : ($sentimentScore >= 70 ? 'Positive' : ($sentimentScore >= 55 ? 'Mixed' : 'Needs Improvement'));

        // 3. Keep top 25 learned domain terms with positive weights
        arsort($termWeights);
        $topTerms = array_slice(array_filter($termWeights, static fn (float $w): bool => $w > 0), 0, 25, true);

        arsort($positiveTags);
        $strengthHighlights = array_keys(array_slice($positiveTags, 0, 6, true));
        if ($strengthHighlights === [] && $count > 0 && ($ratingSum / $count) >= 4.5) {
            $strengthHighlights = ['consistent 5-star ratings', 'verified quality'];
        }

        // 4. Per-category Bayesian posteriors
        foreach ($categoryBuckets as $catId => $bucket) {
            $catBayes = round(((1.5 * $priorMean) + $bucket['sum']) / (1.5 + $bucket['count']), 2);
            $catSent = (int) round(max(20, min(99, 72 + (($bucket['sentiment'] / max(1, $bucket['count'])) * 14))));
            arsort($bucket['terms']);
            $categoryPosteriors[$catId] = [
                'category_id' => $catId,
                'category_name' => $bucket['name'],
                'review_count' => $bucket['count'],
                'bayesian_rating' => $catBayes,
                'sentiment_score' => $catSent,
                'top_terms' => array_slice($bucket['terms'], 0, 12, true),
            ];
        }

        // Overall ML confidence (0..100) based on feedback volume, Bayesian posterior, and sentiment consistency
        $volumeConfidence = min(1.0, $count / 5.0);
        $mlQualityIndex = round(
            (($bayesianRating / 5.0) * 65.0)
            + (($sentimentScore / 100.0) * 25.0)
            + ($volumeConfidence * 10.0),
            1
        );

        return [
            'model' => 'Hanaply-NB-TFIDF-v1',
            'trained_on_reviews' => $count,
            'bayesian_rating' => $bayesianRating,
            'sentiment_score' => $sentimentScore,
            'sentiment_label' => $sentimentLabel,
            'ml_quality_index' => $mlQualityIndex,
            'rating_distribution' => $distribution,
            'strength_highlights' => $strengthHighlights,
            'learned_terms' => $topTerms,
            'category_posteriors' => $categoryPosteriors,
        ];
    }

    /**
     * Tokenize text into normalized lowercase words.
     *
     * @return list<string>
     */
    public static function tokenize(string $text): array
    {
        $clean = strtolower((string) preg_replace('/[^a-zA-Z0-9\s]/', ' ', $text));
        $parts = preg_split('/\s+/', $clean, -1, PREG_SPLIT_NO_EMPTY);

        return $parts ?: [];
    }
}
