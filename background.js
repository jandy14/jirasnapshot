// Jira Sprint Compare Background Script
class BackgroundManager {
    constructor() {
        this.init();
    }

    init() {
        console.log('Jira Sprint Compare Background 초기화');
        this.setupMessageListeners();
        this.setupInstallListener();
    }

    setupMessageListeners() {
        chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
            switch (request.action) {
                case 'getTabData':
                    this.getTabData(sender.tab.id).then(sendResponse);
                    return true; // 비동기 응답을 위해 true 반환
                case 'updateBadge':
                    this.updateBadge(request.count);
                    sendResponse({ success: true });
                    break;
            }
        });
    }

    setupInstallListener() {
        chrome.runtime.onInstalled.addListener((details) => {
            if (details.reason === 'install') {
                console.log('Jira Sprint Compare 확장프로그램이 설치되었습니다.');
                this.showWelcomePage();
            }
        });
    }

    async getTabData(tabId) {
        try {
            const response = await chrome.tabs.sendMessage(tabId, {
                action: 'getSprintData'
            });
            return response;
        } catch (error) {
            console.error('탭 데이터 가져오기 실패:', error);
            return null;
        }
    }

    updateBadge(count) {
        if (count > 0) {
            chrome.action.setBadgeText({ text: count.toString() });
            chrome.action.setBadgeBackgroundColor({ color: '#ff4444' });
        } else {
            chrome.action.setBadgeText({ text: '' });
        }
    }

    showWelcomePage() {
        chrome.tabs.create({
            url: chrome.runtime.getURL('welcome.html')
        });
    }
}

// 백그라운드 매니저 초기화
new BackgroundManager(); 