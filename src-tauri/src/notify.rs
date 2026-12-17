//! Native Windows notifications for timers and planner reminders.
use std::sync::Mutex;
use tauri::Manager;
use windows::{
    core::{IInspectable, HSTRING},
    Data::Xml::Dom::XmlDocument,
    Foundation::TypedEventHandler,
    UI::Notifications::{
        NotificationSetting, ToastNotification, ToastNotificationManager, ToastNotifier,
    },
};

const APP_ID: &str = "dev.prism.workspace";

/// Click handlers only work while the notification object is alive.
static SHOWN: Mutex<Vec<ToastNotification>> = Mutex::new(Vec::new());

/// Windows drops notifications from an unknown app. The portable copy has no installer to register
/// it, so Prism records its display name for the current user, which needs no administrator rights.
fn register() -> std::io::Result<()> {
    let (key, _) = winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER)
        .create_subkey(format!(r"Software\Classes\AppUserModelId\{APP_ID}"))?;
    key.set_value("DisplayName", &"Prism")
}

fn escape(text: &str, limit: usize) -> String {
    let mut out = String::new();
    for character in text.chars().take(limit) {
        match character {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            // Control characters are not allowed in XML, even escaped.
            c if c.is_control() || matches!(c, '\u{FFFE}' | '\u{FFFF}') => out.push(' '),
            c => out.push(c),
        }
    }
    out
}

fn toast_xml(title: &str, body: &str) -> String {
    format!(
        "<toast><visual><binding template=\"ToastGeneric\"><text>{}</text><text>{}</text></binding></visual></toast>",
        escape(title, 100),
        escape(body, 300)
    )
}

fn blocked(notifier: &ToastNotifier) -> Option<&'static str> {
    // A first notification can report no setting yet; Windows still shows it.
    match notifier.Setting() {
        Ok(NotificationSetting::DisabledForUser) => Some("Notifications are turned off in Windows Settings. Reminders still appear inside Prism."),
        Ok(NotificationSetting::DisabledForApplication) => Some("Notifications for Prism are turned off in Windows Settings. Reminders still appear inside Prism."),
        Ok(NotificationSetting::DisabledByGroupPolicy) => Some("This PC's policy blocks notifications. Reminders still appear inside Prism."),
        _ => None,
    }
}

pub fn show(app: tauri::AppHandle, title: &str, body: &str) -> Result<(), String> {
    register()
        .map_err(|error| format!("Windows could not register Prism's notifications: {error}"))?;
    let send = || -> windows::core::Result<Option<&'static str>> {
        let notifier = ToastNotificationManager::CreateToastNotifierWithId(&HSTRING::from(APP_ID))?;
        if let Some(reason) = blocked(&notifier) {
            return Ok(Some(reason));
        }
        let xml = XmlDocument::new()?;
        xml.LoadXml(&HSTRING::from(toast_xml(title, body)))?;
        let toast = ToastNotification::CreateToastNotification(&xml)?;
        toast.Activated(&TypedEventHandler::<ToastNotification, IInspectable>::new(
            move |_, _| {
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.unminimize();
                    let _ = window.set_focus();
                }
                Ok(())
            },
        ))?;
        notifier.Show(&toast)?;
        let mut shown = SHOWN.lock().unwrap_or_else(|error| error.into_inner());
        if shown.len() >= 8 {
            shown.remove(0);
        }
        shown.push(toast);
        Ok(None)
    };
    match send() {
        Ok(None) => Ok(()),
        Ok(Some(reason)) => Err(reason.into()),
        Err(error) => Err(format!(
            "Windows could not show the notification: {}",
            error.message()
        )),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn task_titles_cannot_break_the_notification() {
        let xml = toast_xml("Due <b> & \"x\"", "line\u{1}\n\u{FFFF}two</text>");
        let document = XmlDocument::new().unwrap();
        document.LoadXml(&HSTRING::from(xml)).unwrap();
        let texts = document
            .GetElementsByTagName(&HSTRING::from("text"))
            .unwrap();
        assert_eq!(texts.Length().unwrap(), 2);
        assert_eq!(
            texts.Item(0).unwrap().InnerText().unwrap(),
            "Due <b> & \"x\""
        );
        assert_eq!(
            texts.Item(1).unwrap().InnerText().unwrap(),
            "line   two</text>"
        );
    }
}
