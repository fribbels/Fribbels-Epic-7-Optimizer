const equipmentRows = [
    ['inputNecklaceStat', 'Necklace'],
    ['inputRingStat', 'Ring'],
    ['inputBootsStat', 'Boots'],
    ['inputSet1', 'Set slot 1'],
    ['inputSet2', 'Set slot 2'],
    ['inputSet3', 'Set slot 3'],
    ['inputExcludeSet', 'Exclude sets'],
];

module.exports = function renderTemplateDetails(template, inputs) {
    const details = document.getElementById('optimizerTemplateDetails');
    document.getElementById('optimizerTemplateDetailsEmpty').hidden = Boolean(template);
    details.textContent = '';
    if (!template) return;

    const { fields, selections, modStats } = template;
    const sections = {
        'Stat filters': [],
        'Rating filters': [],
        'Skill filters': [],
        'Substat priority': [],
        'Accessory main stats': [],
        'Sets': [],
        'Options': [],
        'Substat modification priority': [],
    };

    for (const input of inputs) {
        const value = fields[input.id];
        if (input.type === 'checkbox' && typeof value === 'boolean' && !input.parentElement.style.display) {
            sections.Options.push([input.labels[0].textContent.trim(), i18next.t(value ? 'On' : 'Off')]);
        } else if (input.classList.contains('sliderInput') && value !== undefined) {
            const formattedValue = input.id === 'filterSliderInput' ? value + '%' : value;
            sections['Substat priority'].push([input.previousElementSibling.textContent.trim(), formattedValue]);
        } else if (input.classList.contains('optimizer-number-input') && input.nextElementSibling?.matches('.inputStatLabel')) {
            const label = input.nextElementSibling;
            const max = fields[label.nextElementSibling.id];
            const hasMin = value !== '' && value != null;
            const hasMax = max !== '' && max != null;
            if (!hasMin && !hasMax) continue;

            const bounds = hasMin && hasMax ? `${value} – ${max}` : hasMin ? `≥ ${value}` : `≤ ${max}`;
            const group = input.classList.contains('skill-number-input') ? 'Skill filters'
                : input.classList.contains('rating-number-input') ? 'Rating filters' : 'Stat filters';
            sections[group].push([label.textContent.trim(), bounds]);
        }
    }

    const none = i18next.t('None');
    if (template.enhanceLimit) {
        const options = Array.from(document.getElementById('optionsEnhanceLimit').options);
        const minimum = template.enhanceLimit[0];
        const label = options.find(option => option.value === minimum)?.textContent.trim();
        sections.Options.push([i18next.t('Minimum enhance'), label || none]);
    }
    for (const [id, label] of equipmentRows) {
        const options = Array.from(document.getElementById(id).options);
        const values = (selections[id] || []).map(value => options.find(option => option.value === value)?.textContent.trim() || value);
        const group = id.endsWith('Stat') ? 'Accessory main stats' : 'Sets';
        sections[group].push([i18next.t(label), values.join(', ') || none]);
    }

    const modRows = sections['Substat modification priority'];
    modRows.push(
        [i18next.t('Wanted substats'), (modStats.keepStats || []).map(stat => i18next.t(stat)).join(', ') || none],
        [i18next.t("Don't change"), (modStats.ignoreStats || []).map(stat => i18next.t(stat)).join(', ') || none],
        [i18next.t('Unwanted substats'), (modStats.discardStats || []).map(stat => i18next.t(stat)).join(', ') || none]
    );
    if (modStats.modGrade) {
        modRows.push([i18next.t('Mod Grade'), i18next.t(modStats.modGrade === 'lesser' ? 'Lesser' : 'Greater')]);
    }
    if (modStats.keepStatOptions) {
        const rule = modStats.keepStatOptions === 'replace' ? 'Allow replacing wanted with wanted' : 'Never replace wanted stats';
        modRows.push([i18next.t('Wanted Stats'), i18next.t(rule)]);
    }
    if (modStats.limitRolls != null) modRows.push([i18next.t('Limit Rolls'), modStats.limitRolls]);
    if (modStats.rollQuality != null) modRows.push([i18next.t('Roll Quality'), modStats.rollQuality + '%']);

    for (const [title, rows] of Object.entries(sections)) {
        if (!rows.length) continue;
        const section = document.createElement('section');
        const heading = document.createElement('h4');
        const list = document.createElement('dl');
        heading.textContent = i18next.t(title);
        for (const [label, value] of rows) {
            const term = document.createElement('dt');
            const description = document.createElement('dd');
            term.textContent = label;
            description.textContent = value;
            list.append(term, description);
        }
        section.append(heading, list);
        details.append(section);
    }
};
