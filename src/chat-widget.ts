import {
  ApiError,
  askAssistant,
  type ChatHistoryMessage,
  type ChatProductCard,
} from './api';

const MAX_CHAT_MESSAGE_LENGTH = 300;
const MAX_HISTORY_MESSAGES = 4;

export interface ChatWidgetOptions {
  getProductHref?: (product: ChatProductCard) => string | null;
  onSelectProduct?: (product: ChatProductCard) => void;
}

const formatBrl = (value: number): string =>
  new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(value);

const sanitizeImageUrl = (url: string): string | null => {
  const trimmed = url.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('/')) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.href;
    }
  } catch {
    return null;
  }

  return null;
};

export function initChatWidget(options: ChatWidgetOptions = {}): void {
  const toggleBtn = document.getElementById('chat-toggle-btn') as HTMLButtonElement | null;
  const panel = document.getElementById('chat-panel') as HTMLElement | null;
  const closeBtn = document.getElementById('chat-close-btn') as HTMLButtonElement | null;
  const messagesEl = document.getElementById('chat-messages') as HTMLElement | null;
  const suggestionsEl = document.getElementById('chat-suggestions') as HTMLElement | null;
  const formEl = document.getElementById('chat-form') as HTMLFormElement | null;
  const inputEl = document.getElementById('chat-input') as HTMLInputElement | null;
  const sendBtn = document.getElementById('chat-send-btn') as HTMLButtonElement | null;

  if (!toggleBtn || !panel || !closeBtn || !messagesEl || !formEl || !inputEl || !sendBtn) {
    return;
  }

  let isOpen = false;
  let isLoading = false;
  const history: ChatHistoryMessage[] = [];

  const scrollToBottom = (): void => {
    messagesEl.scrollTop = messagesEl.scrollHeight;
  };

  const setOpen = (open: boolean): void => {
    isOpen = open;
    panel.hidden = !open;
    panel.classList.toggle('is-open', open);
    toggleBtn.setAttribute('aria-expanded', String(open));
    toggleBtn.classList.toggle('is-hidden', open);

    if (open) {
      scrollToBottom();
      requestAnimationFrame(() => inputEl.focus());
    } else {
      toggleBtn.focus();
    }
  };

  const setLoadingState = (loading: boolean): void => {
    isLoading = loading;
    inputEl.disabled = loading;
    sendBtn.disabled = loading || inputEl.value.trim().length === 0;

    if (suggestionsEl) {
      const suggestionButtons = suggestionsEl.querySelectorAll<HTMLButtonElement>(
        '.chat-suggestion-btn'
      );
      suggestionButtons.forEach((btn) => {
        btn.disabled = loading;
      });
    }
  };

  const updateSendButtonState = (): void => {
    sendBtn.disabled = isLoading || inputEl.value.trim().length === 0;
  };

  const buildProductCardElement = (product: ChatProductCard): HTMLElement => {
    const href = options.getProductHref?.(product) ?? null;
    const isLink = Boolean(href && !options.onSelectProduct);
    const cardEl = isLink ? document.createElement('a') : document.createElement('button');

    cardEl.className = 'chat-product-card';

    if (isLink && href) {
      (cardEl as HTMLAnchorElement).href = href;
    } else {
      (cardEl as HTMLButtonElement).type = 'button';
      cardEl.addEventListener('click', () => {
        if (options.onSelectProduct) {
          options.onSelectProduct(product);
          return;
        }
        if (href) {
          window.location.assign(href);
        }
      });
    }

    const safeImage = sanitizeImageUrl(product.image);
    if (safeImage) {
      const img = document.createElement('img');
      img.className = 'chat-product-thumb';
      img.src = safeImage;
      img.alt = product.name;
      img.loading = 'lazy';
      cardEl.appendChild(img);
    }

    const info = document.createElement('div');
    info.className = 'chat-product-info';

    const nameEl = document.createElement('span');
    nameEl.className = 'chat-product-name';
    nameEl.textContent = product.name;

    const metaEl = document.createElement('div');
    metaEl.className = 'chat-product-meta';

    const priceEl = document.createElement('strong');
    priceEl.className = 'chat-product-price';
    priceEl.textContent = formatBrl(product.price);

    const stockEl = document.createElement('span');
    stockEl.className =
      product.stock > 0
        ? 'chat-product-stock is-available'
        : 'chat-product-stock is-unavailable';
    stockEl.textContent =
      product.stock > 0 ? `Em estoque (${product.stock})` : 'Indisponível';

    metaEl.append(priceEl, stockEl);
    info.append(nameEl, metaEl);
    cardEl.appendChild(info);

    return cardEl;
  };

  const appendMessage = (
    role: 'user' | 'assistant',
    text: string,
    extra: { products?: ChatProductCard[]; isError?: boolean } = {}
  ): void => {
    const wrapper = document.createElement('div');
    wrapper.className = `chat-message chat-message--${role}`;

    const bubble = document.createElement('div');
    bubble.className = 'chat-bubble';
    if (extra.isError) {
      bubble.classList.add('chat-bubble--error');
    }
    bubble.textContent = text;
    wrapper.appendChild(bubble);

    if (role === 'assistant' && extra.products && extra.products.length > 0) {
      const cardsList = document.createElement('div');
      cardsList.className = 'chat-product-list';
      for (const product of extra.products) {
        cardsList.appendChild(buildProductCardElement(product));
      }
      wrapper.appendChild(cardsList);
    }

    messagesEl.appendChild(wrapper);
    scrollToBottom();
  };

  const appendTypingIndicator = (): HTMLElement => {
    const wrapper = document.createElement('div');
    wrapper.className = 'chat-message chat-message--assistant chat-message--loading';
    wrapper.setAttribute('aria-label', 'Assistente digitando');

    const bubble = document.createElement('div');
    bubble.className = 'chat-bubble chat-bubble--typing';

    for (let i = 0; i < 3; i++) {
      const dot = document.createElement('span');
      dot.className = 'chat-typing-dot';
      bubble.appendChild(dot);
    }

    wrapper.appendChild(bubble);
    messagesEl.appendChild(wrapper);
    scrollToBottom();
    return wrapper;
  };

  const pushHistory = (userMessage: string, assistantAnswer: string): void => {
    history.push(
      { role: 'user', text: userMessage },
      { role: 'assistant', text: assistantAnswer }
    );
    if (history.length > MAX_HISTORY_MESSAGES) {
      history.splice(0, history.length - MAX_HISTORY_MESSAGES);
    }
  };

  const submitQuestion = async (rawQuestion: string): Promise<void> => {
    const question = rawQuestion.trim().slice(0, MAX_CHAT_MESSAGE_LENGTH);
    if (!question || isLoading) {
      return;
    }

    if (suggestionsEl) {
      suggestionsEl.hidden = true;
    }

    appendMessage('user', question);
    inputEl.value = '';
    setLoadingState(true);

    const typingEl = appendTypingIndicator();

    try {
      const response = await askAssistant(question, [...history]);
      typingEl.remove();
      appendMessage('assistant', response.answer, {
        products: response.products,
      });
      pushHistory(question, response.answer);
    } catch (error) {
      typingEl.remove();
      const errorMessage =
        error instanceof ApiError
          ? error.message
          : 'Não foi possível consultar o assistente agora. Tente novamente em instantes.';
      appendMessage('assistant', errorMessage, { isError: true });
    } finally {
      setLoadingState(false);
      updateSendButtonState();
      if (isOpen) {
        inputEl.focus();
      }
    }
  };

  toggleBtn.addEventListener('click', () => setOpen(!isOpen));
  closeBtn.addEventListener('click', () => setOpen(false));

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && isOpen) {
      setOpen(false);
    }
  });

  inputEl.addEventListener('input', updateSendButtonState);

  formEl.addEventListener('submit', (event) => {
    event.preventDefault();
    void submitQuestion(inputEl.value);
  });

  if (suggestionsEl) {
    suggestionsEl.addEventListener('click', (event) => {
      const target = event.target as HTMLElement | null;
      const btn = target?.closest<HTMLButtonElement>('.chat-suggestion-btn');
      const question = btn?.dataset.question?.trim();
      if (question) {
        void submitQuestion(question);
      }
    });
  }

  updateSendButtonState();
}