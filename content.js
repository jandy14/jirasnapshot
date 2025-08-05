// Jira Sprint Compare Content Script
class JiraSprintCompare {
    constructor() {
        this.currentSprint = null;
        this.previousSprint = null;
        this.statusChanges = new Map();
        this.isTrackingEnabled = false;
        this.jiraApi = new JiraApi();
        this.savedDifferences = null; // 저장된 differences
        this.init();
    }

    init() {
        console.log('Jira Sprint Compare 초기화 중...');
        this.setupMessageListener();
        this.observePageChanges();
        this.injectStatusTracking();
        this.setupScrollListener();
    }

    setupMessageListener() {
        chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
            switch (request.action) {
                case 'getSprintData':
                    sendResponse(this.getCurrentSprintData());
                    break;
                case 'getSprintList':
                    this.getSprintList().then(sendResponse);
                    return true;
                    break;
                case 'getRapidSprintReport':
                    this.jiraApi.getRapidSprintReport(request.sprintId).then(sendResponse);
                    return true;
                case 'getBacklogData':
                    this.jiraApi.getBacklogData().then(backlogData => {
                        const backlogStatusMap = this.jiraApi.extractBacklogStatusFromAPI(backlogData);
                        sendResponse(backlogStatusMap);
                    });
                    return true;
                case 'displayStatusChangesOnBacklog':
                    this.displayStatusChangesOnBacklog(request.differences);
                    sendResponse({ success: true });
                    break;
                case 'displayStatusChangesOff':
                    this.savedDifferences = null;
                    this.displayStatusChangeAllRefresh(null, true);
                    sendResponse({ success: true });
                    break;
            }
        });
    }

    observePageChanges() {
        // 페이지 변경 감지
        const observer = new MutationObserver((mutations) => {
            mutations.forEach((mutation) => {
                if (mutation.type === 'childList') {
                    this.handlePageChange();
                }
            });
        });

        observer.observe(document.body, {
            childList: true,
            subtree: true
        });
    }

    handlePageChange() {
        // 백로그 페이지가 로드되었는지 확인
        if (this.isBacklogPage()) {
            // this.extractStatusChanges();
        }
    }

    isBacklogPage() {
        return window.location.href.includes('/backlog');
    }

    async extractSprintInfo() {
        // 2. API에서 상세 정보 가져오기
        await this.extractSprintInfoFromAPI();
    }

    extractSprintInfoFromDOM() {
        // 현재 스프린트 정보 추출 (기존 방식)
        const sprintHeader = document.querySelector('[data-testid="sprint-header"]') || 
                           document.querySelector('.sprint-header') ||
                           document.querySelector('[class*="sprint"]');
        
        if (sprintHeader) {
            const sprintText = sprintHeader.textContent;
            const match = sprintText.match(/(\d{4}년\s*\d+월\s*\d+주)/);
            if (match) {
                this.currentSprint = {
                    name: match[1],
                    date: new Date(),
                    totalIssues: this.countTotalIssues(),
                    completedIssues: this.countCompletedIssues()
                };
            }
        }
    }

    async extractSprintInfoFromAPI() {
        try {
            // URL에서 프로젝트 키와 보드 ID 추출
            const urlParts = window.location.pathname.split('/');
            const projectKey = urlParts[urlParts.indexOf('projects') + 1];
            const boardId = urlParts[urlParts.indexOf('boards') + 1];
            
            if (projectKey && boardId) {
                // 현재 활성 스프린트 정보 가져오기
                const activeSprint = await this.jiraApi.getActiveSprint(boardId);
                if (activeSprint) {
                    this.currentSprint = {
                        ...this.currentSprint,
                        id: activeSprint.id,
                        name: activeSprint.name,
                        startDate: activeSprint.startDate,
                        endDate: activeSprint.endDate,
                        goal: activeSprint.goal,
                        state: activeSprint.state
                    };
                }
            }
        } catch (error) {
            console.error('API에서 스프린트 정보 가져오기 실패:', error);
        }
    }

    async getSprintList() {
        try {            
            let boardId = this.jiraApi.getBoardId();
            
            if (boardId) {
                const sprintList = await this.jiraApi.getSprintList(boardId);
                return sprintList;
            } else {
                return [];
            }
        } catch (error) {
            console.error('❌ 스프린트 목록 가져오기 실패:', error);
            return [];
        }
    }

    countTotalIssues() {
        const issueRows = document.querySelectorAll('[data-testid="issue-row"]') ||
                         document.querySelectorAll('[class*="issue-row"]') ||
                         document.querySelectorAll('tr[data-issue-key]');
        return issueRows.length;
    }

    countCompletedIssues() {
        const completedRows = document.querySelectorAll('[data-testid="issue-row"] [class*="completed"]') ||
                            document.querySelectorAll('[class*="issue-row"] [class*="done"]') ||
                            document.querySelectorAll('tr[data-issue-key] [class*="completed"]');
        return completedRows.length;
    }

    injectStatusTracking() {
        // 상태 변화 표시를 위한 CSS 주입
        const style = document.createElement('style');
        style.textContent = `
            .jira-status-change {
                position: relative;
                display: inline-flex;
                align-items: center;
                padding: 2px 6px;
                border-radius: 3px;
                font-size: 12px;
                font-weight: 500;
                margin-left: 8px;
                background: #fff3cd;
                border: 1px solid #ffeaa7;
                color: #856404;
                animation: pulse 2s infinite;
            }
            
            .jira-status-change .status-change-info {
                display: flex;
                align-items: center;
                gap: 4px;
            }
            
            .jira-status-change .status-from {
                color: #666;
                font-weight: 500;
                background: #f8f9fa;
                padding: 2px 4px;
                border-radius: 2px;
                font-size: 10px;
            }
            
            .jira-status-change .status-arrow {
                color: #999;
                font-size: 10px;
            }
            
            .jira-status-change .status-to {
                color: #0052cc;
                font-weight: 500;
                background: #e3f2fd;
                padding: 2px 4px;
                border-radius: 2px;
                font-size: 10px;
            }
            
            .jira-status-change .change-tooltip {
                position: absolute;
                bottom: 100%;
                left: 50%;
                transform: translateX(-50%);
                background: #333;
                color: white;
                padding: 4px 8px;
                border-radius: 4px;
                font-size: 10px;
                white-space: nowrap;
                opacity: 0;
                visibility: hidden;
                transition: opacity 0.3s, visibility 0.3s;
                z-index: 1000;
                margin-bottom: 4px;
            }
            
            .jira-status-change:hover .change-tooltip {
                opacity: 1;
                visibility: visible;
            }
            
            @keyframes pulse {
                0% { opacity: 1; }
                50% { opacity: 0.8; }
                100% { opacity: 1; }
            }
        `;
        document.head.appendChild(style);
    }

    removeStatusDisplay() {
        const statusDisplays = document.querySelectorAll('.jira-status-change');
        statusDisplays.forEach(display => display.remove());
    }

    getCurrentSprintData() {
        return {
            currentSprint: this.currentSprint,
            previousSprint: this.previousSprint,
            totalIssues: this.countTotalIssues(),
            completedIssues: this.countCompletedIssues(),
            statusChanges: Array.from(this.statusChanges.values())
        };
    }

    // 백로그 페이지에 상태 변화 표시
    displayStatusChangesOnBacklog(differences) {
        // differences 저장
        this.savedDifferences = differences;
        
        // 기존 상태 변화 표시 제거
        this.removeStatusDisplay();
        
        if (!differences || differences.length === 0) {
            return;
        }
        
        // 각 차이점에 대해 백로그 페이지에 표시
        this.displayStatusChangeAllRefresh(differences);
    }

    // 스크롤 이벤트 리스너 설정
    setupScrollListener() {
        // 기존 타이머 제거
        if (this.statusCheckTimer) {
            clearInterval(this.statusCheckTimer);
        }
        
        // 0.1초마다 실행되는 타이머 설정
        this.statusCheckTimer = setInterval(() => {
            this.handleStatusCheck();
        }, 60);
    }

    // 상태 체크 핸들러
    handleStatusCheck() {
        if (this.savedDifferences && this.savedDifferences.length > 0) {
            // 기존 상태 변화 표시 제거
            this.removeStatusDisplay();
            
            // 저장된 differences 다시 적용
            this.displayStatusChangeOnBacklog(this.savedDifferences);
        }
    }

    displayStatusChangeAllRefresh(differences, onlyRemove = false) {
        const allIssueCards = document.querySelectorAll('div[data-testid^="software-backlog.card-list.card.content-container."]');
        allIssueCards.forEach(issueCard => {
            const existingPrevStatus = issueCard.querySelector('.jira-prev-status');
            if (existingPrevStatus) existingPrevStatus.remove();
        });
        if (!onlyRemove) {
            this.displayStatusChangeOnBacklog(differences);
        }
    }

    displayStatusChangeOnBacklog(differences) {
        // 모든 이슈 카드 찾기
        const allIssueCards = document.querySelectorAll('div[data-testid^="software-backlog.card-list.card.content-container."]');

        allIssueCards.forEach(issueCard => {
            // 이슈 키 추출
            const keyDiv = issueCard.querySelector('[data-component-selector="software-backlog.card-list.card.card-contents.key"]');
            if (!keyDiv) return;

            const fullText = keyDiv.textContent.trim();
            const issueKey = fullText.split(' ')[0];
            // 상태 표시 영역 찾기
            const statusArea = issueCard.querySelector('[data-testid*="status"]') || 
                              issueCard.querySelector('[data-status]') ||
                              issueCard.querySelector('[aria-label*="status"]') ||
                              issueCard.querySelector('[title*="status"]');
            
            if (!statusArea) return;
            
            // 이미 표시된 요소가 있으면 건너뛰기
            const existingPrevStatus = statusArea.parentNode.querySelector('.jira-prev-status');
            if (existingPrevStatus) return;
            
            // 현재 이슈가 differences에 있는지 확인
            const currentDiff = differences.find(diff => diff.issueKey === issueKey);
            
            // 이전 상태 표시 요소 생성
            const prevStatusDisplay = document.createElement('div');
            prevStatusDisplay.className = 'jira-prev-status';
            prevStatusDisplay.style.cssText = `
                width: 60px;
                display: inline-block;
                margin-right: 8px;
                font-size: 11px;
                color: #666;
                text-align: center;
                overflow: hidden;
                text-overflow: ellipsis;
                white-space: nowrap;
            `;
            
            if (currentDiff && currentDiff.sprintEndStatus) {
                prevStatusDisplay.textContent = `${currentDiff.sprintEndStatus} →`;
                prevStatusDisplay.style.color = '#0052cc';
                prevStatusDisplay.style.fontWeight = '500';
            } else {
                prevStatusDisplay.textContent = '';
            }
            
            // statusArea의 형제 요소로 추가
            statusArea.parentNode.insertBefore(prevStatusDisplay, statusArea);
        });
    }
}

// Jira API 클래스
class JiraApi {
    constructor() {
        this.baseUrl = this.getBaseUrl();
    }

    getBaseUrl() {
        const url = window.location.href;
        const match = url.match(/https:\/\/([^\/]+)/);
        const baseUrl = match ? `https://${match[1]}` : null;
        return baseUrl;
    }

    async makeRequest(endpoint, options = {}) {
        try {
            const baseUrl = this.getBaseUrl();
            const url = `${baseUrl}${endpoint}`;
            
            const response = await fetch(url, {
                method: 'GET',
                headers: {
                    'Content-Type': 'application/json',
                    'Accept': 'application/json',
                    ...options.headers
                },
                ...options
            });
            
            if (!response.ok) {
                throw new Error(`API 요청 실패: ${response.status} ${response.statusText}`);
            }
            
            const data = await response.json();
            return data;
        } catch (error) {
            console.error('❌ JiraApi: API 요청 실패:', error);
            throw error;
        }
    }

    async getActiveSprint(boardId) {
        try {
            const response = await this.makeRequest(`/rest/agile/1.0/board/${boardId}/sprint?state=active`);
            return response.values && response.values.length > 0 ? response.values[0] : null;
        } catch (error) {
            console.error('활성 스프린트 가져오기 실패:', error);
            return null;
        }
    }

    async getSprintList(boardId) {
        try {
            const response = await this.makeRequest(`/rest/agile/1.0/board/${boardId}/sprint`);
            const sprintList = response.values || [];
            return sprintList;
        } catch (error) {
            console.error('❌ 스프린트 목록 가져오기 실패:', error);
            return [];
        }
    }

    async getSprintIssues(sprintId) {
        try {
            console.log('🔍 API: 스프린트 이슈 요청');
            console.log('스프린트 ID:', sprintId);
            console.log('API URL:', `${this.baseUrl}/rest/agile/1.0/sprint/${sprintId}/issue`);
            
            const response = await this.makeRequest(`/sprint/${sprintId}/issue`);
            console.log('📥 API 응답:', response);
            
            const issues = response.issues || [];
            console.log('📊 이슈 개수:', issues.length);
            
            return issues;
        } catch (error) {
            console.error('❌ 스프린트 이슈 가져오기 실패:', error);
            console.error('에러 상세:', error.message);
            return [];
        }
    }

    async getSprintReport(sprintId) {
        try {
            const response = await this.makeRequest(`/sprint/${sprintId}/report`);
            return response;
        } catch (error) {
            console.error('❌ 스프린트 리포트 가져오기 실패:', error);
            return null;
        }
    }

    async getRapidSprintReport(sprintId) {
        try {
            console.log('🔍 Rapid 스프린트 리포트 API 호출');
            console.log('sprintId:', sprintId);
            const response = await this.makeRequest(`/rest/greenhopper/1.0/rapid/charts/sprintreport?rapidViewId=38&sprintId=${sprintId}`);
            console.log('📥 Rapid 스프린트 리포트 응답:', response);
            return response;
        } catch (error) {
            console.error('❌ Rapid 스프린트 리포트 가져오기 실패:', error);
            return null;
        }
    }

    async getBacklogData() {
        try {
            const boardId = this.getBoardId();

            console.log('🔍 백로그 데이터 API 호출');
            const response = await this.makeRequest(`/rest/greenhopper/1.0/xboard/plan/v2/backlog/data?forceConsistency=true&operation=fetchBacklogData&rapidViewId=${boardId}`);
            console.log('📥 백로그 데이터 응답:', response);
            return response;
        } catch (error) {
            console.error('❌ 백로그 데이터 가져오기 실패:', error);
            return null;
        }
    }

    getBoardId() {
        let boardId = null;
        
        // 방법 1: URL에서 boardId 추출
        const urlParts = window.location.pathname.split('/');
        
        const boardIndex = urlParts.indexOf('boards');
        if (boardIndex !== -1 && boardIndex + 1 < urlParts.length) {
            boardId = urlParts[boardIndex + 1];
        }
        
        // 방법 2: URL 매칭으로 찾기
        if (!boardId) {
            const urlMatch = window.location.href.match(/boards\/(\d+)/);
            if (urlMatch) {
                boardId = urlMatch[1];
            }
        }
        
        // 방법 3: 백로그 페이지에서 boardId 찾기
        if (!boardId) {
            const boardElement = document.querySelector('[data-board-id]') ||
                               document.querySelector('[data-rapid-view-id]') ||
                               document.querySelector('[data-testid*="board"]');
            
            if (boardElement) {
                boardId = boardElement.getAttribute('data-board-id') ||
                         boardElement.getAttribute('data-rapid-view-id');
            }
        }
        
        // 방법 4: 하드코딩된 값 사용 (임시)
        if (!boardId) {
            boardId = '38'; // sample.json에서 확인한 rapidViewId
            console.log('하드코딩된 boardId 사용:', boardId);
        }
        
        return boardId;
    }

    extractBacklogStatusFromAPI(backlogData) {
        if (!backlogData || !backlogData.issues) {
            console.log('❌ 백로그 데이터가 없거나 issues가 없습니다.');
            return {};
        }
        
        const statusMap = {};
        
        backlogData.issues.forEach((issue, index) => {
            const issueKey = issue.key;
            const statusName = issue.statusName;
            
            if (issueKey && statusName) {
                statusMap[issueKey] = statusName;
            } else {
                console.log(`❌ 이슈 ${index + 1}: 키 또는 상태가 없음 (key: ${issueKey}, status: ${statusName})`);
            }
        });
        
        return statusMap;
    }
}

// 확장프로그램 초기화
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
        new JiraSprintCompare();
    });
} else {
    new JiraSprintCompare();
} 