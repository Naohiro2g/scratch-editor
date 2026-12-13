import React from 'react';
import {renderWithIntl} from '../../helpers/intl-helpers.jsx';
import MenuBar from '../../../src/components/menu-bar/menu-bar';
import {menuInitialState} from '../../../src/reducers/menus';
import {LoadingState} from '../../../src/reducers/project-state';
import {DEFAULT_MODE} from '../../../src/lib/settings/color-mode';
import {fireEvent} from '@testing-library/react';

import {PLATFORM} from '../../../src/lib/platform';

import configureStore from 'redux-mock-store';
import {Provider} from 'react-redux';
import VM from '@scratch/scratch-vm';
import {MenuRefProvider} from '../../../src/contexts/menu-ref-context.jsx';

describe('MenuBar Component', () => {
    const makeStore = function ({
        sandboxRoute = 'sb.mc-remote.com',
        vm = new VM()
    } = {}) {
        return configureStore()({
            locales: {
                isRtl: false,
                locale: 'en-US'
            },
            scratchGui: {
                alerts: {
                    alertsList: []
                },
                menus: menuInitialState,
                projectChanged: false,
                projectState: {
                    loadingState: LoadingState.NOT_LOADED
                },
                settings: {
                    colorMode: DEFAULT_MODE
                },
                mcremoteConnectionTarget: {
                    sandboxRoute: sandboxRoute
                },
                timeTravel: {
                    year: 'NOW'
                },
                vm: vm,
                platform: {
                    platform: PLATFORM.WEB
                }
            }
        });
    };

    const getComponentWithStore = function (props = {}, storeOptions = {}) {
        const store = makeStore(storeOptions);
        return {
            store,
            component: (<Provider store={store}>
                <MenuRefProvider>
                    <MenuBar {...props} />
                </MenuRefProvider>
            </Provider>)
        };
    };

    const getComponent = function (props = {}, storeOptions = {}) {
        return getComponentWithStore(props, storeOptions).component;
    };

    test('menu bar with no About handler has no About button', () => {
        const {container} = renderWithIntl(getComponent());
        const button = container.querySelector('button[aria-label="About menu"]');
        expect(button).toBeFalsy();
    });

    test('menu bar with an About handler has an About button', () => {
        const onClickAbout = jest.fn();
        const {container} = renderWithIntl(getComponent({onClickAbout}));
        const button = container.querySelector('button[aria-label="About menu"]');
        expect(button).toBeTruthy();
    });

    describe('Save to your computer button', () => {
        const findSaveToComputerButton = container =>
            Array.from(container.querySelectorAll('button'))
                .find(button => button.textContent === 'Save to your computer');

        test('is absent by default', () => {
            const {container} = renderWithIntl(getComponent());
            expect(findSaveToComputerButton(container)).toBeFalsy();
        });

        test('is shown when showSaveToComputer is set and canSave is not', () => {
            const {container} = renderWithIntl(getComponent({showSaveToComputer: true}));
            expect(findSaveToComputerButton(container)).toBeTruthy();
        });

        test('defers to the online save status when canSave is set', () => {
            const {container} = renderWithIntl(getComponent({canSave: true, showSaveToComputer: true}));
            expect(findSaveToComputerButton(container)).toBeFalsy();
        });

        test('clicking it saves the project and reports telemetry', () => {
            const onProjectTelemetryEvent = jest.fn();
            const {component, store} = getComponentWithStore({
                showSaveToComputer: true,
                onProjectTelemetryEvent
            });
            const saveProjectSb3 = jest.spyOn(store.getState().scratchGui.vm, 'saveProjectSb3')
                .mockReturnValue(new Promise(() => {}));
            const {container} = renderWithIntl(component);

            fireEvent.click(findSaveToComputerButton(container));
            expect(saveProjectSb3).toHaveBeenCalledTimes(1);
            expect(onProjectTelemetryEvent).toHaveBeenCalledWith('projectDidSave', expect.anything());
            saveProjectSb3.mockRestore();
        });
    });

    describe('My Stuff / My Dashboard button', () => {
        const getLoggedInComponent = accountMenuOptions => getComponent({
            username: 'someone',
            accountMenuOptions: {
                canHaveSession: true,
                ...accountMenuOptions
            }
        });

        test('shows the My Stuff button when only myStuffUrl is set', () => {
            const {container} = renderWithIntl(getLoggedInComponent({myStuffUrl: '/mystuff'}));
            expect(container.querySelector('a[aria-label="My Stuff"]').getAttribute('href')).toBe('/mystuff');
            expect(container.querySelector('a[aria-label="My Dashboard"]')).toBeFalsy();
        });

        test('shows the My Dashboard button instead of My Stuff when dashboardUrl is set', () => {
            const {container} = renderWithIntl(getLoggedInComponent({
                myStuffUrl: '/mystuff',
                dashboardUrl: '/dashboard'
            }));
            expect(container.querySelector('a[aria-label="My Dashboard"]').getAttribute('href')).toBe('/dashboard');
            expect(container.querySelector('a[aria-label="My Stuff"]')).toBeFalsy();
        });

        test('shows neither button when no URL is set', () => {
            const {container} = renderWithIntl(getLoggedInComponent({}));
            expect(container.querySelector('a[aria-label="My Stuff"]')).toBeFalsy();
            expect(container.querySelector('a[aria-label="My Dashboard"]')).toBeFalsy();
        });
    });

    describe('triggering About button handler', () => {
        test('clicking on About button calls the handler', () => {
            const onClickAbout = jest.fn();
            const {container} = renderWithIntl(getComponent({onClickAbout}));
            const button = container.querySelector('button[aria-label="About menu"]');
    
            fireEvent.click(button);
            expect(onClickAbout).toHaveBeenCalledTimes(1);
        });
    
        test('not clicking on About button does not call the handler', () => {
            const onClickAbout = jest.fn();
            renderWithIntl(getComponent({onClickAbout}));
    
            expect(onClickAbout).toHaveBeenCalledTimes(0);
        });
    });

    test('McRemote target sync does not push a target while the bundled runtime is disabled', () => {
        const vm = new VM();
        vm.setMcRemoteConnectionTarget = jest.fn();
        renderWithIntl(getComponent({}, {
            sandboxRoute: 'sb-dev.mc-remote.com',
            vm
        }));

        expect(vm.setMcRemoteConnectionTarget).not.toHaveBeenCalled();
    });

    test('McRemote connection menu is absent while the bundled runtime is disabled', () => {
        localStorage.removeItem('mcremote.connectionTarget.v1');
        const {component, store} = getComponentWithStore();
        const {container} = renderWithIntl(component);
        const settingsButton = container.querySelector('button[aria-label="Settings menu"]');
        fireEvent.click(settingsButton);
        const button = container.querySelector('button[aria-label="mc-remote connection menu"]');

        expect(button).toBeNull();
        expect(localStorage.getItem('mcremote.connectionTarget.v1')).toBeNull();
        expect(store.getActions()).toEqual([]);
    });
});
