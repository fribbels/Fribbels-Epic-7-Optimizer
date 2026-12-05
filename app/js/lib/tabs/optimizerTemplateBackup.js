function isRecord(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

module.exports = function parseTemplateBackup(text, inputs, gearSelectors) {
    const backup = JSON.parse(text.replace(/^\uFEFF/, ''));
    if (!isRecord(backup) || backup.version !== 1 || !Array.isArray(backup.templates)) {
        throw new Error('Unsupported optimizer template backup');
    }

    for (const template of backup.templates) {
        if (!isRecord(template) || typeof template.name !== 'string' ||
            !template.name.trim() || template.name.trim().length > 80 ||
            !isRecord(template.fields) || !isRecord(template.selections) || !isRecord(template.modStats)) {
            throw new Error('Invalid optimizer template');
        }

        for (const input of inputs) {
            const value = template.fields[input.id];
            const valid = input.type === 'checkbox' ? typeof value === 'boolean'
                : typeof value === 'string' && (value === '' || Number.isFinite(Number(value)));
            if (!valid) throw new Error('Invalid optimizer template field');
        }

        for (const id of gearSelectors) {
            const values = template.selections[id];
            if (!Array.isArray(values) || values.some(value => typeof value !== 'string')) {
                throw new Error('Invalid optimizer template selection');
            }
        }

        const { enhanceLimit } = template;
        if (enhanceLimit !== undefined && (!Array.isArray(enhanceLimit) || enhanceLimit.length > 1 ||
            enhanceLimit.some(value => !['0', '3', '6', '9', '12', '15'].includes(value)))) {
            throw new Error('Invalid optimizer template enhancement filter');
        }
        const { keepStats, ignoreStats, discardStats, modGrade, keepStatOptions, rollQuality, limitRolls } = template.modStats;
        for (const stats of [keepStats, ignoreStats, discardStats]) {
            if (stats != null && (!Array.isArray(stats) || stats.some(stat => typeof stat !== 'string'))) {
                throw new Error('Invalid optimizer template substats');
            }
        }
        if ((modGrade != null && !['lesser', 'greater'].includes(modGrade)) ||
            (keepStatOptions != null && !['replace', 'noReplace', 'neverReplace'].includes(keepStatOptions)) ||
            (rollQuality != null && (!Number.isFinite(rollQuality) || rollQuality < 0 || rollQuality > 100)) ||
            (limitRolls != null && (!Number.isInteger(limitRolls) || limitRolls < 1 || limitRolls > 6))) {
            throw new Error('Invalid optimizer template modification preferences');
        }
        delete template.heroSettings;
        delete template.excludedHeroes;
        template.name = template.name.trim();
    }

    return backup.templates;
};
