<?php

namespace App\Support;

use Illuminate\Validation\ValidationException;

class AppearancePalette
{
    public const DEFAULTS = [
        'primary' => '#087f76', 'accent' => '#34d1bf', 'background' => '#f3f6f8',
        'surface' => '#ffffff', 'text' => '#1b2b31', 'muted' => '#526e78', 'border' => '#d6e1e5',
        'sidebar' => '#10292c', 'sidebar_text' => '#d5e2e6', 'success' => '#176a46',
        'warning' => '#8c6117', 'danger' => '#a13845', 'info' => '#38659a',
    ];

    public static function validate(array $palette): array
    {
        $palette = array_map('strtolower', $palette);
        foreach ([['text', 'surface'], ['text', 'background'], ['muted', 'surface'], ['muted', 'background'], ['sidebar_text', 'sidebar']] as [$foreground, $background]) {
            if (self::contrast($palette[$foreground], $palette[$background]) < 4.5) {
                throw ValidationException::withMessages(['palette.'.$foreground => 'Choose a more readable '.$foreground.' color against '.$background.' (contrast must be at least 4.5:1).']);
            }
        }

        return $palette;
    }

    private static function contrast(string $first, string $second): float
    {
        $luminance = function (string $hex): float {
            $channels = array_map(function (string $channel): float {
                $value = hexdec($channel) / 255;

                return $value <= 0.04045 ? $value / 12.92 : (($value + 0.055) / 1.055) ** 2.4;
            }, str_split(substr($hex, 1), 2));

            return $channels[0] * 0.2126 + $channels[1] * 0.7152 + $channels[2] * 0.0722;
        };
        $values = [$luminance($first), $luminance($second)];

        return (max($values) + 0.05) / (min($values) + 0.05);
    }
}
