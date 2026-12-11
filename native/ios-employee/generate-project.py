"""Generate the NEVORA Employee SwiftUI Xcode project deterministically (Python stdlib only).

Configuration/NEVORA.storekit is the local App Store for Run in Xcode: the two plans at their prices, signed by
Xcode, so NEVORA's server refuses them (only Apple's own chain is accepted). Use it to try the purchase sheet.
Folders are Xcode 16+ synchronized groups, so adding a Swift file, string catalog or asset under App/ or UITests/
needs no regeneration. Re-run only when targets or build settings change:  python3 native/ios-employee/generate-project.py
"""
from pathlib import Path
import json
import plistlib

root = Path(__file__).resolve().parent
objects = {}
DEVELOPMENT_BUNDLE = 'com.velani.nevora.employee.development'
BUNDLE = '$(NEVORA_APPLICATION_BUNDLE_ID)'
# Phase 3: the App Group the widgets read, and the keychain group the notification service reads (entitlements below).
APP_GROUP = 'group.' + BUNDLE
SHARED_KEYCHAIN = '$(AppIdentifierPrefix)' + BUNDLE + '.shared'
TEAM = ''  # Signing team is chosen at build time: DEVELOPMENT_TEAM=XXXXXXXXXX (never committed).


def add(kind, **value):
    key = f'{len(objects) + 1:024X}'
    objects[key] = dict(isa=kind, **value)
    return key


def configurations(settings, debug_only=None, release_only=None):
    values = []
    for name in ['Debug', 'Release']:
        config = dict(settings)
        config.update(SWIFT_OPTIMIZATION_LEVEL='-Onone' if name == 'Debug' else '-O')
        config.update(SWIFT_ACTIVE_COMPILATION_CONDITIONS='DEBUG' if name == 'Debug' else '')
        config.update((debug_only or {}) if name == 'Debug' else (release_only or {}))
        values.append(add('XCBuildConfiguration', name=name, buildSettings=config))
    return add('XCConfigurationList', buildConfigurations=values, defaultConfigurationIsVisible=0, defaultConfigurationName='Release')


app_folder = add('PBXFileSystemSynchronizedRootGroup', path='App', sourceTree='<group>',
                 exceptions=[])
ui_folder = add('PBXFileSystemSynchronizedRootGroup', path='UITests', sourceTree='<group>', exceptions=[])
config_folder = add('PBXFileSystemSynchronizedRootGroup', path='Configuration', sourceTree='<group>', exceptions=[])
kit_package = add('XCLocalSwiftPackageReference', relativePath='Kit')
kit_product = add('XCSwiftPackageProductDependency', package=kit_package, productName='NevoraEmployeeKit')
app_product = add('PBXFileReference', explicitFileType='wrapper.application', includeInIndex=0, path='NEVORA.app', sourceTree='BUILT_PRODUCTS_DIR')
ui_product = add('PBXFileReference', explicitFileType='wrapper.cfbundle', includeInIndex=0, path='NevoraEmployeeUITests.xctest', sourceTree='BUILT_PRODUCTS_DIR')
products = add('PBXGroup', children=[app_product, ui_product], name='Products', sourceTree='<group>')
main_group = add('PBXGroup', children=[app_folder, ui_folder, config_folder, products], sourceTree='<group>')

common = dict(
    SWIFT_VERSION='6.0', SWIFT_STRICT_CONCURRENCY='complete', IPHONEOS_DEPLOYMENT_TARGET='18.0', SDKROOT='iphoneos',
    TARGETED_DEVICE_FAMILY='1', CODE_SIGN_STYLE='Automatic', DEVELOPMENT_TEAM=TEAM,
    CURRENT_PROJECT_VERSION='1', MARKETING_VERSION='1.0.0', ENABLE_USER_SCRIPT_SANDBOXING='YES',
    LOCALIZATION_PREFERS_STRING_CATALOGS='YES', SWIFT_EMIT_LOC_STRINGS='YES',
    NEVORA_APPLICATION_BUNDLE_ID=DEVELOPMENT_BUNDLE, NEVORA_APS_ENVIRONMENT='development',
)
app_settings = dict(
    common, PRODUCT_NAME='NEVORA', PRODUCT_MODULE_NAME='NevoraEmployee', PRODUCT_BUNDLE_IDENTIFIER=BUNDLE,
    ASSETCATALOG_COMPILER_APPICON_NAME='AppIcon', GENERATE_INFOPLIST_FILE='NO',
    CODE_SIGN_ENTITLEMENTS='$(NEVORA_MAIN_ENTITLEMENTS)',
    NEVORA_MAIN_ENTITLEMENTS='Configuration/NevoraEmployee.entitlements',
    LD_RUNPATH_SEARCH_PATHS='$(inherited) @executable_path/Frameworks',
    NEVORA_BACKEND_ORIGIN='', NEVORA_PORTAL_DOMAIN='', ENABLE_PREVIEWS='YES',
)
ui_settings = dict(
    common, PRODUCT_NAME='NevoraEmployeeUITests', PRODUCT_MODULE_NAME='NevoraEmployeeUITests',
    PRODUCT_BUNDLE_IDENTIFIER=BUNDLE + '.uitests', GENERATE_INFOPLIST_FILE='YES', TEST_TARGET_NAME='NEVORA',
    LD_RUNPATH_SEARCH_PATHS='$(inherited) @executable_path/Frameworks @loader_path/Frameworks',
)


def phases(frameworks=()):
    return [add('PBXSourcesBuildPhase', buildActionMask=2147483647, files=[], runOnlyForDeploymentPostprocessing=0),
            add('PBXFrameworksBuildPhase', buildActionMask=2147483647,
                files=[add('PBXBuildFile', productRef=product) for product in frameworks], runOnlyForDeploymentPostprocessing=0),
            add('PBXResourcesBuildPhase', buildActionMask=2147483647, files=[], runOnlyForDeploymentPostprocessing=0)]


app = add('PBXNativeTarget', name='NEVORA', productName='NEVORA', productReference=app_product,
          productType='com.apple.product-type.application',
          buildConfigurationList=configurations(app_settings,
                                                debug_only=dict(INFOPLIST_FILE='Configuration/Debug-Info.plist'),
                                                release_only=dict(INFOPLIST_FILE='Configuration/Release-Info.plist')),
          buildPhases=phases([kit_product]), buildRules=[], dependencies=[],
          fileSystemSynchronizedGroups=[app_folder], packageProductDependencies=[kit_product])
ui = add('PBXNativeTarget', name='NevoraEmployeeUITests', productName='NevoraEmployeeUITests', productReference=ui_product,
         productType='com.apple.product-type.bundle.ui-testing', buildConfigurationList=configurations(ui_settings),
         buildPhases=phases(), buildRules=[], dependencies=[], fileSystemSynchronizedGroups=[ui_folder])
project = add('PBXProject',
              attributes={'BuildIndependentTargetsInParallel': 'YES', 'LastSwiftUpdateCheck': '2700', 'LastUpgradeCheck': '2700',
                          'TargetAttributes': {app: {'CreatedOnToolsVersion': '27.0'},
                                               ui: {'CreatedOnToolsVersion': '27.0', 'TestTargetID': app}}},
              buildConfigurationList=configurations(dict(CLANG_ENABLE_MODULES='YES', CLANG_ENABLE_OBJC_ARC='YES'),
                                                     debug_only=dict(ONLY_ACTIVE_ARCH='YES', DEBUG_INFORMATION_FORMAT='dwarf'),
                                                     release_only=dict(DEBUG_INFORMATION_FORMAT='dwarf-with-dsym', VALIDATE_PRODUCT='YES')),
              developmentRegion='en', hasScannedForEncodings=0, knownRegions=['en', 'es', 'Base'],
              mainGroup=main_group, minimizedProjectReferenceProxies=1, preferredProjectObjectVersion=77,
              productRefGroup=products, projectDirPath='', projectRoot='', targets=[app, ui],
              packageReferences=[kit_package])
proxy = add('PBXContainerItemProxy', containerPortal=project, proxyType=1, remoteGlobalIDString=app, remoteInfo='NEVORA')
objects[ui]['dependencies'] = [add('PBXTargetDependency', target=app, targetProxy=proxy)]

# Phase 3 (docs/native/phase-3-plan.md): the widget extension and the folder it shares with the app. Added after the
# original objects so their IDs stay the same. Shared/ holds what both processes compile or load: the Live Activity
# attributes, the widget tokens and the Inter font. The App Group, push and keychain entitlements are wired (Jose's
# decision, Dec 7): Xcode's automatic signing registers them on the Apple account at the first device build after Jose
# signs in. Simulator builds with CODE_SIGN_IDENTITY=- don't contact Apple.
shared_folder = add('PBXFileSystemSynchronizedRootGroup', path='Shared', sourceTree='<group>', exceptions=[])
widgets_folder = add('PBXFileSystemSynchronizedRootGroup', path='Widgets', sourceTree='<group>', exceptions=[])
widgets_kit = add('XCSwiftPackageProductDependency', package=kit_package, productName='NevoraEmployeeKit')
widgets_product = add('PBXFileReference', explicitFileType='wrapper.app-extension', includeInIndex=0, path='NevoraWidgets.appex', sourceTree='BUILT_PRODUCTS_DIR')
objects[products]['children'].append(widgets_product)
objects[main_group]['children'][2:2] = [shared_folder, widgets_folder]
widgets_settings = dict(
    common, PRODUCT_NAME='NevoraWidgets', PRODUCT_MODULE_NAME='NevoraWidgets', PRODUCT_BUNDLE_IDENTIFIER=BUNDLE + '.widgets',
    GENERATE_INFOPLIST_FILE='NO', INFOPLIST_FILE='Configuration/Widgets-Info.plist', SKIP_INSTALL='YES',
    CODE_SIGN_ENTITLEMENTS='Configuration/NevoraWidgets.entitlements',
    APPLICATION_EXTENSION_API_ONLY='YES', ENABLE_PREVIEWS='YES',
    LD_RUNPATH_SEARCH_PATHS='$(inherited) @executable_path/Frameworks @executable_path/../../Frameworks',
)
widgets = add('PBXNativeTarget', name='NevoraWidgets', productName='NevoraWidgets', productReference=widgets_product,
              productType='com.apple.product-type.app-extension', buildConfigurationList=configurations(widgets_settings),
              buildPhases=phases([widgets_kit]), buildRules=[], dependencies=[],
              fileSystemSynchronizedGroups=[widgets_folder, shared_folder], packageProductDependencies=[widgets_kit])
embed = add('PBXCopyFilesBuildPhase', buildActionMask=2147483647, dstPath='', dstSubfolderSpec=13,
            files=[add('PBXBuildFile', fileRef=widgets_product, settings={'ATTRIBUTES': ['RemoveHeadersOnCopy']})],
            name='Embed Foundation Extensions', runOnlyForDeploymentPostprocessing=0)
objects[app]['buildPhases'].append(embed)
objects[app]['fileSystemSynchronizedGroups'].append(shared_folder)
widgets_proxy = add('PBXContainerItemProxy', containerPortal=project, proxyType=1, remoteGlobalIDString=widgets, remoteInfo='NevoraWidgets')
objects[app]['dependencies'].append(add('PBXTargetDependency', target=widgets, targetProxy=widgets_proxy))
objects[project]['targets'].append(widgets)
objects[project]['attributes']['TargetAttributes'][widgets] = {'CreatedOnToolsVersion': '27.0'}

# Phase 3, feature 4: the notification service that rewrites the Owner's request banner from a short preview, and the
# Banner/ folder it shares with the app (the app builds the same banner in Debug for Simulator checks). The keychain
# group it reads the Owner's session from is in the entitlements below; without a preview the banner stays "Open NEVORA.".
banner_folder = add('PBXFileSystemSynchronizedRootGroup', path='Banner', sourceTree='<group>', exceptions=[])
service_folder = add('PBXFileSystemSynchronizedRootGroup', path='NotificationService', sourceTree='<group>', exceptions=[])
service_kit = add('XCSwiftPackageProductDependency', package=kit_package, productName='NevoraEmployeeKit')
service_product = add('PBXFileReference', explicitFileType='wrapper.app-extension', includeInIndex=0,
                      path='NevoraNotificationService.appex', sourceTree='BUILT_PRODUCTS_DIR')
objects[products]['children'].append(service_product)
objects[main_group]['children'][4:4] = [banner_folder, service_folder]
service_settings = dict(
    common, PRODUCT_NAME='NevoraNotificationService', PRODUCT_MODULE_NAME='NevoraNotificationService',
    PRODUCT_BUNDLE_IDENTIFIER=BUNDLE + '.notification-service', GENERATE_INFOPLIST_FILE='NO', SKIP_INSTALL='YES',
    APPLICATION_EXTENSION_API_ONLY='YES', NEVORA_BACKEND_ORIGIN='', NEVORA_PORTAL_DOMAIN='',
    CODE_SIGN_ENTITLEMENTS='Configuration/NevoraNotificationService.entitlements',
    LD_RUNPATH_SEARCH_PATHS='$(inherited) @executable_path/Frameworks @executable_path/../../Frameworks',
)
service = add('PBXNativeTarget', name='NevoraNotificationService', productName='NevoraNotificationService', productReference=service_product,
              productType='com.apple.product-type.app-extension',
              buildConfigurationList=configurations(service_settings,
                                                    debug_only=dict(INFOPLIST_FILE='Configuration/NotificationService-Debug-Info.plist'),
                                                    release_only=dict(INFOPLIST_FILE='Configuration/NotificationService-Release-Info.plist')),
              buildPhases=phases([service_kit]), buildRules=[], dependencies=[],
              fileSystemSynchronizedGroups=[service_folder, banner_folder], packageProductDependencies=[service_kit])
objects[embed]['files'].append(add('PBXBuildFile', fileRef=service_product, settings={'ATTRIBUTES': ['RemoveHeadersOnCopy']}))
objects[app]['fileSystemSynchronizedGroups'].append(banner_folder)
service_proxy = add('PBXContainerItemProxy', containerPortal=project, proxyType=1, remoteGlobalIDString=service, remoteInfo='NevoraNotificationService')
objects[app]['dependencies'].append(add('PBXTargetDependency', target=service, targetProxy=service_proxy))
objects[project]['targets'].append(service)
objects[project]['attributes']['TargetAttributes'][service] = {'CreatedOnToolsVersion': '27.0'}

# A Release build needs the backend it talks to. Without one the app opens on a configuration error, so the build
# stops here and says what to set (Codex RC audit, Dec 10, 2026: the default Release resolved to an empty origin).
# Release accepts HTTPS only. Debug and the Simulator tests are untouched.
release_guard = add('PBXShellScriptBuildPhase', alwaysOutOfDate=1, buildActionMask=2147483647, files=[], inputFileListPaths=[],
                    inputPaths=[], name='Check the Release backend', outputFileListPaths=[], outputPaths=[],
                    runOnlyForDeploymentPostprocessing=0, shellPath='/bin/sh',
                    shellScript='if [ "$CONFIGURATION" = "Release" ]; then\n'
                                '  if ! printf "%s" "$NEVORA_BACKEND_ORIGIN" | /usr/bin/grep -Eiq '
                                "'^https://([a-z0-9]([a-z0-9-]*[a-z0-9])?\\.)+[a-z]([a-z0-9-]*[a-z0-9])?(:[0-9]+)?/?$'; then\n"
                                '    echo "error: Set NEVORA_BACKEND_ORIGIN to the HTTPS origin for this Release build '
                                '(for example https://qa.example.com)."; exit 1\n'
                                '  fi\n'
                                'fi\n')
objects[app]['buildPhases'].insert(0, release_guard)


def encode(value, level=0):
    if isinstance(value, dict):
        return '{\n' + ''.join('\t' * (level + 1) + json.dumps(key) + ' = ' + encode(item, level + 1) + ';\n'
                               for key, item in value.items()) + '\t' * level + '}'
    if isinstance(value, list):
        return '(' + ', '.join(encode(item, level + 1) for item in value) + ')'
    return json.dumps(value)


project_dir = root / 'NevoraEmployee.xcodeproj'
project_dir.mkdir(exist_ok=True)
(project_dir / 'project.pbxproj').write_text(
    '// !$*UTF8*$!\n' + encode(dict(archiveVersion=1, classes={}, objectVersion=77, objects=objects, rootObject=project)) + '\n')

scheme_dir = project_dir / 'xcshareddata/xcschemes'
scheme_dir.mkdir(parents=True, exist_ok=True)


def ref(target, product, name):
    return (f'<BuildableReference BuildableIdentifier="primary" BlueprintIdentifier="{target}" BuildableName="{product}" '
            f'BlueprintName="{name}" ReferencedContainer="container:NevoraEmployee.xcodeproj"/>')


app_ref, ui_ref = ref(app, 'NEVORA.app', 'NEVORA'), ref(ui, 'NevoraEmployeeUITests.xctest', 'NevoraEmployeeUITests')
(scheme_dir / 'NEVORA.xcscheme').write_text(f'''<?xml version="1.0" encoding="UTF-8"?>
<Scheme LastUpgradeVersion="2700" version="1.7">
<BuildAction parallelizeBuildables="YES" buildImplicitDependencies="YES"><BuildActionEntries>
<BuildActionEntry buildForTesting="YES" buildForRunning="YES" buildForProfiling="YES" buildForArchiving="YES" buildForAnalyzing="YES">{app_ref}</BuildActionEntry>
</BuildActionEntries></BuildAction>
<TestAction buildConfiguration="Debug" systemAttachmentLifetime="keepNever" preferredScreenCaptureFormat="screenshots" selectedDebuggerIdentifier="Xcode.DebuggerFoundation.Debugger.LLDB" selectedLauncherIdentifier="Xcode.IDEFoundation.Launcher.LLDB" shouldUseLaunchSchemeArgsEnv="YES">
<Testables><TestableReference skipped="NO">{ui_ref}</TestableReference></Testables></TestAction>
<LaunchAction buildConfiguration="Debug" selectedDebuggerIdentifier="Xcode.DebuggerFoundation.Debugger.LLDB" selectedLauncherIdentifier="Xcode.IDEFoundation.Launcher.LLDB" launchStyle="0" useCustomWorkingDirectory="NO" ignoresPersistentStateOnLaunch="NO" debugDocumentVersioning="YES" allowLocationSimulation="NO"><BuildableProductRunnable runnableDebuggingMode="0">{app_ref}</BuildableProductRunnable><StoreKitConfigurationFileReference identifier="../../Configuration/NEVORA.storekit"/></LaunchAction>
<ProfileAction buildConfiguration="Release" shouldUseLaunchSchemeArgsEnv="YES" useCustomWorkingDirectory="NO" debugDocumentVersioning="YES"><BuildableProductRunnable runnableDebuggingMode="0">{app_ref}</BuildableProductRunnable></ProfileAction>
<AnalyzeAction buildConfiguration="Debug"/><ArchiveAction buildConfiguration="Release" revealArchiveInOrganizer="YES"/>
</Scheme>
''')

configuration = root / 'Configuration'
configuration.mkdir(exist_ok=True)
for name in ['Debug', 'Release']:
    info = {
        'CFBundleDevelopmentRegion': 'en', 'CFBundleLocalizations': ['en', 'es'], 'CFBundleAllowMixedLocalizations': True,
        'CFBundleExecutable': '$(EXECUTABLE_NAME)', 'CFBundleIdentifier': '$(PRODUCT_BUNDLE_IDENTIFIER)',
        'CFBundleInfoDictionaryVersion': '6.0', 'CFBundleName': 'NEVORA', 'CFBundleDisplayName': 'NEVORA',
        'CFBundlePackageType': 'APPL', 'CFBundleShortVersionString': '$(MARKETING_VERSION)', 'CFBundleVersion': '$(CURRENT_PROJECT_VERSION)',
        'LSRequiresIPhoneOS': True, 'ITSAppUsesNonExemptEncryption': False,
        'NEVORABackendOrigin': '$(NEVORA_BACKEND_ORIGIN)',
        'NEVORAPortalDomain': '$(NEVORA_PORTAL_DOMAIN)',
        'NEVORASharedKeychainGroup': SHARED_KEYCHAIN,
        'UIAppFonts': ['Inter.ttf'],
        # No UIUserInterfaceStyle: the app follows the system appearance (dark mode, docs/design/dark-mode.md).
        # Every screen opens on the teal hero or the teal sign-in band, so the status bar is white throughout.
        'UIStatusBarStyle': 'UIStatusBarStyleLightContent', 'UIViewControllerBasedStatusBarAppearance': False,
        'UILaunchScreen': {'UIColorName': 'LaunchBackground'},
        'UIApplicationSceneManifest': {'UIApplicationSupportsMultipleScenes': False},
        'UISupportedInterfaceOrientations': ['UIInterfaceOrientationPortrait'],
        'UIRequiredDeviceCapabilities': ['arm64'],
        # Phase 3: the On shift Live Activity, Face ID to reopen (Spanish in App/InfoPlist.xcstrings), and the links
        # widgets, Live Activities and banners open (nevora://schedule?day=…; no IDs or private text).
        'NSSupportsLiveActivities': True,
        'NSFaceIDUsageDescription': 'NEVORA uses Face ID to open the app on this iPhone.',
        'CFBundleURLTypes': [{'CFBundleURLName': '$(PRODUCT_BUNDLE_IDENTIFIER)', 'CFBundleURLSchemes': ['nevora']}],
    }
    if name == 'Debug':
        # Local QA only: loopback (simulator) and the Mac's private LAN address (physical device). Compiled out of Release.
        info['NSAppTransportSecurity'] = {'NSAllowsLocalNetworking': True}
        info['NSLocalNetworkUsageDescription'] = 'Connects to the NEVORA test server on this network during development.'
    (configuration / f'{name}-Info.plist').write_bytes(plistlib.dumps(info, sort_keys=True))
# Entitlements. The App Group carries the widgets' snapshot. The app lists its own keychain group first, so items saved
# without a group (the session, push keys) stay where they were; the shared group holds only the Owner's session copy for
# the notification service, and is named per bundle so a development build never reads a release build's session.
entitlements = {
    'NevoraEmployee': {'aps-environment': '$(NEVORA_APS_ENVIRONMENT)', 'com.apple.security.application-groups': [APP_GROUP],
                       'keychain-access-groups': ['$(AppIdentifierPrefix)$(PRODUCT_BUNDLE_IDENTIFIER)', SHARED_KEYCHAIN],
                       # Universal links for the Development host and the QA signup and company hosts (added with the
                       # Owner integration, f874ed9b9; kept here so regenerating doesn't drop them).
                       'com.apple.developer.associated-domains': [
                           'applinks:nevora-ios-development-20261207.onrender.com', 'applinks:signup-ios-qa.nevora.team',
                           'applinks:company-a.portal-ios-qa.nevora.team', 'applinks:company-b.portal-ios-qa.nevora.team']},
    'NevoraWidgets': {'com.apple.security.application-groups': [APP_GROUP]},
    'NevoraNotificationService': {'keychain-access-groups': [SHARED_KEYCHAIN]},
}
entitlements['NevoraEmployee-AppStore'] = {
    **entitlements['NevoraEmployee'],
    'com.apple.developer.associated-domains': [
        'applinks:signup.nevora.team',
        'applinks:portal.nevora.team',
        'applinks:*.portal.nevora.team',
    ],
}
for name, value in entitlements.items():
    (configuration / f'{name}.entitlements').write_bytes(plistlib.dumps(value, sort_keys=True))
widgets_info = {
    'CFBundleDevelopmentRegion': 'en', 'CFBundleLocalizations': ['en', 'es'], 'CFBundleAllowMixedLocalizations': True,
    'CFBundleExecutable': '$(EXECUTABLE_NAME)', 'CFBundleIdentifier': '$(PRODUCT_BUNDLE_IDENTIFIER)',
    'CFBundleInfoDictionaryVersion': '6.0', 'CFBundleName': '$(PRODUCT_NAME)', 'CFBundleDisplayName': 'NEVORA',
    'CFBundlePackageType': '$(PRODUCT_BUNDLE_PACKAGE_TYPE)', 'CFBundleShortVersionString': '$(MARKETING_VERSION)',
    'CFBundleVersion': '$(CURRENT_PROJECT_VERSION)', 'UIAppFonts': ['Inter.ttf'],
    'NSExtension': {'NSExtensionPointIdentifier': 'com.apple.widgetkit-extension'},
}
(configuration / 'Widgets-Info.plist').write_bytes(plistlib.dumps(widgets_info, sort_keys=True))
for name in ['Debug', 'Release']:
    service_info = {
        'CFBundleDevelopmentRegion': 'en', 'CFBundleLocalizations': ['en', 'es'], 'CFBundleAllowMixedLocalizations': True,
        'CFBundleExecutable': '$(EXECUTABLE_NAME)', 'CFBundleIdentifier': '$(PRODUCT_BUNDLE_IDENTIFIER)',
        'CFBundleInfoDictionaryVersion': '6.0', 'CFBundleName': '$(PRODUCT_NAME)', 'CFBundleDisplayName': 'NEVORA',
        'CFBundlePackageType': '$(PRODUCT_BUNDLE_PACKAGE_TYPE)', 'CFBundleShortVersionString': '$(MARKETING_VERSION)',
        'CFBundleVersion': '$(CURRENT_PROJECT_VERSION)',
        'NEVORABackendOrigin': '$(NEVORA_BACKEND_ORIGIN)', 'NEVORAPortalDomain': '$(NEVORA_PORTAL_DOMAIN)',
        'NEVORASharedKeychainGroup': SHARED_KEYCHAIN,
        'NSExtension': {'NSExtensionPointIdentifier': 'com.apple.usernotifications.service',
                        'NSExtensionPrincipalClass': '$(PRODUCT_MODULE_NAME).NotificationService'},
    }
    if name == 'Debug':
        service_info['NSAppTransportSecurity'] = {'NSAllowsLocalNetworking': True}
    (configuration / f'NotificationService-{name}-Info.plist').write_bytes(plistlib.dumps(service_info, sort_keys=True))
print('Generated NevoraEmployee.xcodeproj (app, widgets, notification service, UI tests), scheme, Info.plists and entitlements')
