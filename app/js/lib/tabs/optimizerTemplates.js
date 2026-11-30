const fs = require('fs');
const path = require('path');
const remote = require('@electron/remote');
const Swal = require('sweetalert2');
const renderTemplateDetails = require('./optimizerTemplateDetails');
const parseTemplateBackup = require('./optimizerTemplateBackup');

const gearSelectors = [
    'inputSet1', 'inputSet2', 'inputSet3', 'inputExcludeSet',
    'inputNecklaceStat', 'inputRingStat', 'inputBootsStat',
];
const modStatFields = [
    'discardStats', 'ignoreStats', 'keepStats', 'modGrade',
    'keepStatOptions', 'rollQuality', 'limitRolls',
];

module.exports = {
    initialize: (refreshFilters, waitForHeroSelection) => {
        const file = path.join(remote.app.getPath('userData'), 'optimizer-templates.json');
        const picker = document.getElementById('optimizerTemplatePicker');
        const list = document.getElementById('optimizerTemplateList');
        const nameInput = document.getElementById('optimizerTemplateName');
        const save = document.getElementById('saveOptimizerTemplate');
        const remove = document.getElementById('deleteOptimizerTemplate');
        const importButton = document.getElementById('importOptimizerTemplates');
        const exportButton = document.getElementById('exportOptimizerTemplates');
        const transferStatus = document.getElementById('optimizerTemplateTransferStatus');
        const heroPicker = document.getElementById('inputHeroAdd');
        const inputs = document.querySelectorAll(
            '#constraints-panel .optimizer-checkbox, #constraints-panel .optimizer-number-input, ' +
            '#constraints-panel .slider, #constraints-panel .sliderInput'
        );
        let templates = [];
        let busy = false;
        let storageAvailable = true;

        try {
            templates = JSON.parse(fs.readFileSync(file, 'utf8'));
            if (!Array.isArray(templates) || templates.some(template =>
                !template || typeof template.name !== 'string' ||
                !template.fields || !template.selections || !template.modStats
            )) {
                throw new Error('Invalid optimizer template file');
            }
            for (const template of templates) {
                delete template.heroSettings;
                delete template.excludedHeroes;
            }
        } catch (error) {
            if (error.code !== 'ENOENT') {
                console.warn(error);
                storageAvailable = false;
                templates = [];
                Notifier.error('Could not load optimizer templates.');
            }
        }

        const pickerOptions = {
            filter: true,
            placeholder: i18next.t('Choose a template'),
            filterPlaceholder: i18next.t('Search templates'),
            formatNoMatchesFound: () => i18next.t('No matches found'),
            maxHeight: 280,
            width: '100%',
            customFilter: (_label, _query, escapedName, query) => {
                const name = $('<textarea>').html(escapedName).val();
                return name.toLowerCase().includes(query.toLowerCase());
            },
        };
        $(picker).multipleSelect(pickerOptions);
        $(list).multipleSelect(pickerOptions);

        function selectedTemplate(select) {
            return templates[Number(select.value) - 1];
        }

        function render(selectedName = '') {
            picker.options.length = 0;
            list.options.length = 0;
            // The widget interpolates option values into markup. Keep user-supplied names in option text.
            templates.forEach((template, index) => {
                const value = String(index + 1);
                picker.add(new Option(template.name, value));
                list.add(new Option(template.name, value));
            });
            picker.selectedIndex = -1;
            list.selectedIndex = templates.findIndex(template => template.name === selectedName);
            $(picker).multipleSelect('refresh');
            $(list).multipleSelect('refresh');
            updateControls();
        }

        function updateControls() {
            const noTemplates = templates.length === 0;
            for (const select of [picker, list]) {
                select.disabled = busy || noTemplates;
                $(select).multipleSelect(select.disabled ? 'disable' : 'enable');
            }
            save.disabled = busy || !storageAvailable;
            importButton.disabled = busy || !storageAvailable;
            exportButton.disabled = busy || noTemplates;
            refreshDetails();
        }

        async function captureConfiguration(heroId) {
            const fields = {};
            for (const input of inputs) {
                fields[input.id] = input.type === 'checkbox' ? input.checked : input.value;
            }

            const selections = {};
            for (const id of gearSelectors) {
                selections[id] = $('#' + id).multipleSelect('getSelects');
            }

            const enhanceLimit = Selectors.getEnhanceLimit();
            const { hero } = await Api.getHeroById(heroId);
            if (!hero) throw new Error('Could not load the selected hero');

            const modStats = {};
            for (const field of modStatFields) {
                modStats[field] = hero[field] ?? null;
            }
            return { fields, selections, modStats, enhanceLimit };
        }

        async function applyConfiguration(configuration, heroId) {
            const result = await Api.setModStats(configuration.modStats, heroId);
            if (result === 'ERROR') return false;
            Saves.autoSave();
            if (heroPicker.value !== heroId) return true;

            for (const id of gearSelectors) {
                $('#' + id).multipleSelect('setSelects', configuration.selections[id] || [], true);
            }
            for (const input of inputs) {
                const value = configuration.fields[input.id];
                if (value === undefined) continue;
                if (input.type === 'checkbox') {
                    input.checked = value;
                } else if (input.type === 'range') {
                    input['rangeslider-js'].update({value: Number(value)});
                } else if (input.classList.contains('sliderInput')) {
                    input.setAttribute('value', value);
                } else {
                    input.value = value;
                }
            }

            if (configuration.enhanceLimit) {
                $('#optionsEnhanceLimit').multipleSelect('setSelects', configuration.enhanceLimit, true);
                Settings.saveSettings();
            }
            return true;
        }

        function persist(nextTemplates, selectedName) {
            const temporaryFile = file + '.tmp';
            fs.writeFileSync(temporaryFile, JSON.stringify(nextTemplates, null, 2));
            fs.renameSync(temporaryFile, file);
            templates = nextTemplates;
            render(selectedName);
        }

        async function confirm(title) {
            const result = await Swal.fire({
                titleText: i18next.t(title),
                showCancelButton: true,
                confirmButtonText: i18next.t('OK'),
                cancelButtonText: i18next.t('Cancel'),
            });
            return result.isConfirmed;
        }

        async function run(action) {
            if (busy) return;
            busy = true;
            updateControls();
            try {
                await action();
            } catch (error) {
                console.warn(error);
                Notifier.error('Could not complete the optimizer template action.');
            } finally {
                busy = false;
                $(picker).multipleSelect('setSelects', [], true);
                updateControls();
            }
        }

        function refreshDetails() {
            remove.disabled = busy || !list.value;
            renderTemplateDetails(selectedTemplate(list), inputs);
        }

        $(list).on('change', () => {
            nameInput.value = selectedTemplate(list)?.name || '';
            refreshDetails();
        });

        save.addEventListener('click', () => run(async () => {
            const name = nameInput.value.trim();
            const heroId = heroPicker.value;
            if (!name) {
                nameInput.focus();
                return;
            }
            if (!heroId) {
                Notifier.warn('Select a hero in the optimizer first.');
                return;
            }

            const existingIndex = templates.findIndex(template => template.name === name);
            if (existingIndex >= 0 && !await confirm('Replace this optimizer template?')) return;
            await waitForHeroSelection();
            if (heroPicker.value !== heroId) return;

            const configuration = await captureConfiguration(heroId);
            const nextTemplates = templates.slice();
            nextTemplates[existingIndex < 0 ? nextTemplates.length : existingIndex] = { name, ...configuration };
            persist(nextTemplates, name);
            Notifier.success('Optimizer template saved.');
        }));

        remove.addEventListener('click', () => {
            const name = selectedTemplate(list)?.name;
            return run(async () => {
                if (!name || !await confirm('Delete this optimizer template?')) return;
                persist(templates.filter(template => template.name !== name), '');
                nameInput.value = '';
            });
        });

        const fileFilters = [{ name: 'JSON', extensions: ['json'] }];

        exportButton.addEventListener('click', () => run(async () => {
            const { canceled, filePath } = await remote.dialog.showSaveDialog(remote.getCurrentWindow(), {
                defaultPath: 'fribbels-optimizer-templates.json',
                filters: fileFilters,
            });
            if (canceled || !filePath) return;

            fs.writeFileSync(filePath, JSON.stringify({ version: 1, templates }, null, 2));
            transferStatus.textContent = i18next.t('Exported {{total}} template(s).', { total: templates.length });
        }));

        importButton.addEventListener('click', () => run(async () => {
            const { canceled, filePaths } = await remote.dialog.showOpenDialog(remote.getCurrentWindow(), {
                properties: ['openFile'],
                filters: fileFilters,
            });
            if (canceled || !filePaths.length) return;

            transferStatus.textContent = '';
            const text = fs.readFileSync(filePaths[0], 'utf8');
            let imported;
            try {
                imported = parseTemplateBackup(text, inputs, gearSelectors);
            } catch (error) {
                Notifier.error('Invalid optimizer template file.');
                return;
            }

            const names = new Set(templates.map(template => template.name));
            const additions = [];
            for (const template of imported) {
                if (names.has(template.name)) continue;
                additions.push(template);
                names.add(template.name);
            }
            if (additions.length) {
                persist(templates.concat(additions), selectedTemplate(list)?.name || additions[0].name);
                if (!nameInput.value) nameInput.value = selectedTemplate(list)?.name || '';
            }
            transferStatus.textContent = i18next.t('Imported {{added}} template(s). Skipped {{skipped}} with matching names.', {
                added: additions.length,
                skipped: imported.length - additions.length,
            });
        }));

        $(picker).on('change', () => {
            const template = selectedTemplate(picker);
            if (!template) return;

            return run(async () => {
                const heroId = heroPicker.value;
                if (!heroId) {
                    Notifier.warn('Select a hero in the optimizer first.');
                    return;
                }

                await waitForHeroSelection();
                if (heroPicker.value !== heroId) return;

                if (!await applyConfiguration(template, heroId)) return;
                if (heroPicker.value !== heroId) return;
                await refreshFilters();
                Notifier.success('Optimizer template applied.');
            });
        });

        render();
    },
};
