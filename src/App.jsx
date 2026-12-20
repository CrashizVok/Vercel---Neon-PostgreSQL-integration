import React from "react";
import ReactMarkdown from "react-markdown";
import "./App.css";

const DEFAULT_MODEL = "meta-llama/llama-3.3-70b-instruct";

function upsertConversation(conversations, conversation) {
	return [conversation, ...conversations.filter((item) => item.id !== conversation.id)];
}

export default class App extends React.Component {
	state = {
		isLoading: false,
		conversations: [],
		conversation: {
			id: null,
			title: "",
			model: DEFAULT_MODEL,
			messages: [],
		},
		question: "",
		error: "",
	};

	messagesEndRef = React.createRef();
	loadingConversations = false;

	componentDidMount() {
		void this.loadConversations();
	}

	componentDidUpdate(prevProps, prevState) {
		const previousMessages = prevState.conversation.messages;
		const nextMessages = this.state.conversation.messages;

		if (
			previousMessages.length !== nextMessages.length ||
			prevState.isLoading !== this.state.isLoading ||
			prevState.conversation.id !== this.state.conversation.id
		) {
			this.scrollToBottom();
		}
	}

	scrollToBottom = () => {
		this.messagesEndRef.current?.scrollIntoView({
			behavior: "smooth",
		});
	};

	loadConversations = async () => {
		if (this.loadingConversations) return;
		this.loadingConversations = true;

		try {
			const response = await fetch("/api/conversations");
			const data = await response.json().catch(() => ({}));

			if (!response.ok) {
				throw new Error(data.error || "Could not load conversations");
			}

			this.setState({ conversations: data });

			if (data.length > 0) {
				await this.selectConversation(data[0]);
			}
		} catch (requestError) {
			this.setState({ error: requestError.message });
		} finally {
			this.loadingConversations = false;
		}
	};

	selectConversation = async (conversation) => {
		if (this.state.isLoading) return;

		try {
			const response = await fetch(
				`/api/conversations?id=${encodeURIComponent(conversation.id)}`,
			);
			const data = await response.json().catch(() => ({}));

			if (!response.ok) {
				throw new Error(data.error || "Could not load conversation");
			}

			this.setState({
				error: "",
				question: "",
				conversation: {
					id: data.conversation.id,
					title: data.conversation.title,
					model: data.conversation.model,
					messages: data.messages,
				},
			});
		} catch (requestError) {
			this.setState({ error: requestError.message });
		}
	};

	sendQuestion = async () => {
		const question = this.state.question.trim();

		if (!question || this.state.isLoading) return;

		const pendingMessage = {
			id: `pending-${Date.now()}`,
			role: "user",
			content: question,
			pending: true,
		};
		const conversationId = this.state.conversation.id;

		this.setState((prevState) => ({
			question: "",
			error: "",
			isLoading: true,
			conversation: {
				...prevState.conversation,
				messages: [...prevState.conversation.messages, pendingMessage],
			},
		}));

		try {
			const response = await fetch("/api/chat", {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
				},
				body: JSON.stringify({
					conversationId,
					question,
				}),
			});
			const data = await response.json().catch(() => ({}));

			if (!response.ok) {
				throw new Error(data.error || "Could not send message");
			}

			this.setState((prevState) => ({
				isLoading: false,
				conversation: {
					...prevState.conversation,
					id: data.conversation.id,
					title: data.conversation.title,
					model: data.conversation.model,
					messages: [
						...prevState.conversation.messages.filter((message) => !message.pending),
						data.userMessage,
						data.assistantMessage,
					],
				},
				conversations: upsertConversation(prevState.conversations, data.conversation),
			}));
		} catch (requestError) {
			this.setState((prevState) => ({
				isLoading: false,
				error: requestError.message,
				question: prevState.question || question,
				conversation: {
					...prevState.conversation,
					messages: prevState.conversation.messages.filter((message) => !message.pending),
				},
			}));
		}
	};

	handleDeleteConversation = async (event, conversationId) => {
		event.stopPropagation();

		if (!window.confirm("Delete this conversation and all its messages?")) {
			return;
		}

		try {
			const response = await fetch(
				`/api/conversations?id=${encodeURIComponent(conversationId)}`,
				{ method: "DELETE" },
			);
			const data = await response.json().catch(() => ({}));

			if (!response.ok) {
				throw new Error(data.error || "Could not delete conversation");
			}

			this.setState((prevState) => {
				const conversations = prevState.conversations.filter(
					(conversation) => conversation.id !== conversationId,
				);
				const wasActive = prevState.conversation.id === conversationId;

				if (!wasActive) {
					return { conversations, error: "" };
				}

				return {
					conversations,
					error: "",
					isLoading: false,
					question: "",
					conversation: {
						id: null,
						title: "",
						model: DEFAULT_MODEL,
						messages: [],
					},
				};
			});
		} catch (requestError) {
			this.setState({ error: requestError.message });
		}
	};

	handleEnter = (event) => {
		if (event.key === "Enter" && !event.shiftKey) {
			event.preventDefault();
			void this.sendQuestion();
		}
	};

	handleNewChat = () => {
		if (this.state.isLoading) return;

		this.setState({
			error: "",
			question: "",
			conversation: {
				id: null,
				title: "",
				model: DEFAULT_MODEL,
				messages: [],
			},
		});
	};

	renderSidebarConversations() {
		const { conversations, conversation } = this.state;

		if (conversations.length === 0) {
			return (
				<div className="sidebar-item sidebar-item-empty">
					<span className="sidebar-item-icon">💬</span>
					<span>No conversations yet</span>
				</div>
			);
		}

		return conversations.map((item) => {
			const isActive = conversation.id === item.id;

			return (
				<div className={`sidebar-item ${isActive ? "active" : ""}`} key={item.id}>
					<button
						type="button"
						className="sidebar-item-main"
						onClick={() => this.selectConversation(item)}
					>
						<span className="sidebar-item-icon">💬</span>
						<span className="sidebar-item-title">{item.title}</span>
					</button>

					<button
						type="button"
						className="sidebar-delete-btn"
						onClick={(event) => this.handleDeleteConversation(event, item.id)}
						aria-label={`Delete ${item.title}`}
						title="Delete conversation"
					>
						×
					</button>
				</div>
			);
		});
	}

	render() {
		const { messages } = this.state.conversation;

		return (
			<div className="app-shell">
				<aside className="sidebar">
					<div className="brand">
						<div className="brand-icon">✦</div>
						<div>
							<h1>AI Chat</h1>
							<span>Your AI workspace</span>
						</div>
					</div>

					<button className="new-chat-btn" onClick={this.handleNewChat}>
						<span>＋</span> New conversation
					</button>

					<div className="sidebar-section">
						<span className="sidebar-label">YOUR WORKSPACE</span>
						{this.renderSidebarConversations()}
					</div>

					<div className="sidebar-footer">
						<div className="profile-avatar">U</div>
						<div className="profile-info">
							<strong>Demo User</strong>
							<span>Personal workspace</span>
						</div>
						<span className="settings-icon">⚙</span>
					</div>
				</aside>

				<main className="main-content">
					<header className="topbar">
						<div className="mobile-brand">
							<span className="brand-icon">✦</span>
							<strong>AI Chat</strong>
						</div>

						<div className="model-badge">
							<span className="status-dot"></span>
							{this.state.conversation.model}
						</div>
					</header>

					<section className="chat-area">
						{messages.length === 0 ? (
							<div className="welcome-screen">
								<div className="welcome-icon">✦</div>

								<h2>What can I help you with?</h2>

								<p>
									Start a conversation. Ideas, code, questions or something
									completely different.
								</p>

								<div className="suggestion-grid">
									<button
										className="suggestion-card"
										onClick={() =>
											this.setState({
												question: "Explain how PostgreSQL works.",
											})
										}
									>
										<span className="suggestion-icon purple">◈</span>
										<strong>Explore databases</strong>
										<span>Learn SQL and PostgreSQL</span>
									</button>

									<button
										className="suggestion-card"
										onClick={() =>
											this.setState({
												question: "Help me build a React application.",
											})
										}
									>
										<span className="suggestion-icon blue">⌘</span>
										<strong>Write some code</strong>
										<span>Build something with React</span>
									</button>

									<button
										className="suggestion-card"
										onClick={() =>
											this.setState({
												question: "Explain serverless functions.",
											})
										}
									>
										<span className="suggestion-icon orange">⚡</span>
										<strong>Learn serverless</strong>
										<span>Understand backend APIs</span>
									</button>

									<button
										className="suggestion-card"
										onClick={() =>
											this.setState({
												question: "Give me a project idea.",
											})
										}
									>
										<span className="suggestion-icon green">✧</span>
										<strong>Get inspired</strong>
										<span>Discover a new project</span>
									</button>
								</div>
							</div>
						) : (
							<div className="messages-container">
								{messages.map((msg, index) => {
									const cleaned = msg.content
										.replace(/<think>[\s\S]*?<\/think>/g, "")
										.trim();

									const isUser = msg.role === "user";

									return (
										<div
											className={`message-row ${
												isUser ? "user-row" : "assistant-row"
											}`}
											key={msg.id ?? index}
										>
											{!isUser && (
												<div className="avatar assistant-avatar">✦</div>
											)}

											<div
												className={`message-bubble ${
													isUser ? "user-bubble" : "assistant-bubble"
												}`}
											>
												{isUser ? (
													<div>{cleaned}</div>
												) : (
													<ReactMarkdown>{cleaned}</ReactMarkdown>
												)}
											</div>

											{isUser && <div className="avatar user-avatar">U</div>}
										</div>
									);
								})}

								{this.state.isLoading && (
									<div className="message-row assistant-row">
										<div className="avatar assistant-avatar">✦</div>

										<div className="message-bubble assistant-bubble">
											<div className="typing-indicator">
												<span></span>
												<span></span>
												<span></span>
											</div>
										</div>
									</div>
								)}

								<div ref={this.messagesEndRef} />
							</div>
						)}
					</section>

					<footer className="chat-footer">
						{this.state.error && (
							<p className="input-error" role="alert">
								{this.state.error}
							</p>
						)}

						<div className="input-wrapper">
							<textarea
								value={this.state.question}
								onChange={(event) =>
									this.setState({
										question: event.target.value,
									})
								}
								onKeyDown={this.handleEnter}
								placeholder="Message your AI ..."
								rows={1}
								disabled={this.state.isLoading}
							/>

							<button
								className="send-btn"
								onClick={this.sendQuestion}
								disabled={!this.state.question.trim() || this.state.isLoading}
								aria-label="Send message"
							>
								↑
							</button>
						</div>

						<div className="input-hint">
							Enter to send , Shift + Enter for a new line
						</div>
					</footer>
				</main>
			</div>
		);
	}
}
